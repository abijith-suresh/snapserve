package com.snapserve.account;

import com.snapserve.media.MediaService;
import com.snapserve.shared.exception.ApiException;
import java.nio.charset.StandardCharsets;
import java.util.Collection;
import java.util.HashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/** Creates accounts and checks credentials. Sessions are {@link AuthService}'s concern. */
@Service
public class AccountService {

  /** BCrypt only reads the first 72 bytes of a password; longer ones are rejected, not cut. */
  public static final int PASSWORD_MAX_BYTES = 72;

  public static final int PASSWORD_MIN_LENGTH = 10;

  static final String EMAIL_TAKEN = "An account with this email already exists";

  private final AccountRepository accounts;
  private final CustomerProfileRepository customerProfiles;
  private final ApplicationEventPublisher events;
  private final PasswordEncoder passwordEncoder;
  private final MediaService media;
  private final TransactionTemplate transactions;

  /** Compared against when the email is unknown, so both failure paths cost one BCrypt check. */
  private final String timingDummyHash;

  AccountService(
      AccountRepository accounts,
      CustomerProfileRepository customerProfiles,
      ApplicationEventPublisher events,
      PasswordEncoder passwordEncoder,
      MediaService media,
      PlatformTransactionManager transactionManager) {
    this.transactions = new TransactionTemplate(transactionManager);
    this.media = media;
    this.accounts = accounts;
    this.customerProfiles = customerProfiles;
    this.events = events;
    this.passwordEncoder = passwordEncoder;
    this.timingDummyHash = passwordEncoder.encode(SecureTokens.newToken());
  }

  /**
   * Creates a CUSTOMER or PROVIDER account together with its empty profile. A customer profile is
   * created here; other modules create theirs from the {@link AccountRegistered} event, in the same
   * transaction.
   *
   * @throws ApiException 409 with a field error on {@code email} when the email is taken, ignoring
   *     case
   * @throws IllegalArgumentException for ADMIN, which sign-up can never create
   */
  @Transactional
  public AccountSummary register(
      String displayName, String email, String password, AccountRole role) {
    if (role == AccountRole.ADMIN) {
      throw new IllegalArgumentException("Admin accounts cannot be created through sign-up");
    }
    var account = create(displayName, email, password, role);
    if (role == AccountRole.CUSTOMER) {
      customerProfiles.save(new CustomerProfile(account.id()));
    }
    // Synchronous: the provider module creates the pro's profile in this transaction.
    events.publishEvent(new AccountRegistered(account.id(), role));
    return account.toSummary();
  }

  /**
   * Creates the first admin unless an admin already exists. Returns the created admin, or empty
   * when one already existed.
   */
  @Transactional
  public Optional<AccountSummary> createFirstAdmin(
      String displayName, String email, String password) {
    if (accounts.existsByRole(AccountRole.ADMIN)) {
      return Optional.empty();
    }
    return Optional.of(create(displayName, email, password, AccountRole.ADMIN).toSummary());
  }

  /**
   * Checks an email and password. Unknown email and wrong password are indistinguishable to the
   * caller, in result and in timing.
   *
   * <p>A known account stays locked until the caller's transaction ends, so the session it then
   * starts is one a concurrent password reset still gets to revoke.
   */
  @Transactional
  public Optional<Standing> authenticate(String email, String password) {
    if (!fitsBcrypt(password)) {
      passwordEncoder.matches("", timingDummyHash);
      return Optional.empty();
    }
    var account = accounts.findByEmailForUpdate(normalizeEmail(email));
    if (account.isEmpty()) {
      passwordEncoder.matches(password, timingDummyHash);
      return Optional.empty();
    }
    if (!passwordEncoder.matches(password, account.get().passwordHash())) {
      return Optional.empty();
    }
    return account.map(AccountService::standing);
  }

  @Transactional(readOnly = true)
  public Optional<Standing> find(UUID id) {
    return accounts.findById(id).map(AccountService::standing);
  }

  /**
   * {@link #find}, holding the account's row until the caller's transaction ends, for work that
   * goes on to check or replace the password. Must be the transaction's first read of the account.
   */
  @Transactional(propagation = Propagation.MANDATORY)
  public Optional<Standing> findForUpdate(UUID id) {
    return accounts.findByIdForUpdate(id).map(AccountService::standing);
  }

  /** Display names by account id, in one query; unknown ids are left out. */
  @Transactional(readOnly = true)
  public Map<UUID, String> displayNames(Collection<UUID> ids) {
    return accounts.findAllById(new HashSet<>(ids)).stream()
        .collect(Collectors.toMap(Account::id, Account::displayName));
  }

  /** The name and phone shown on a profile; empty when there is no such account. */
  @Transactional(readOnly = true)
  public Optional<Contact> contact(UUID id) {
    return accounts.findById(id).map(AccountService::contactOf);
  }

  /** Names, phones and photos by account id, in one query; unknown ids are left out. */
  @Transactional(readOnly = true)
  public Map<UUID, Contact> contacts(Collection<UUID> ids) {
    return accounts.findAllById(new HashSet<>(ids)).stream()
        .collect(Collectors.toMap(Account::id, AccountService::contactOf));
  }

  /** The customer's saved service address; empty when none is saved or they aren't a customer. */
  @Transactional(readOnly = true)
  public Optional<CustomerAddress> savedAddress(UUID customerId) {
    return customerProfiles.findById(customerId).flatMap(CustomerProfile::address);
  }

  /**
   * Locks the customer's profile row until the caller's transaction ends, so one customer's booking
   * requests run one after the other and limits on their open requests hold. Callers that also lock
   * a pro must take this lock first.
   *
   * @return false when the account has no customer profile
   */
  @Transactional(propagation = Propagation.MANDATORY)
  public boolean lockCustomerForBooking(UUID customerId) {
    return customerProfiles.findByIdForUpdate(customerId).isPresent();
  }

  /**
   * Replaces the customer's saved service address. Bookings already made keep their own copy.
   *
   * @throws IllegalArgumentException when the account has no customer profile
   */
  @Transactional
  public void saveAddress(UUID customerId, CustomerAddress address) {
    customerProfiles
        .findById(customerId)
        .orElseThrow(() -> new IllegalArgumentException("No customer " + customerId))
        .saveAddress(address);
  }

  /**
   * Replaces an account's display name and phone. Surrounding whitespace is dropped; a blank phone
   * clears it.
   *
   * @throws IllegalArgumentException when there is no such account
   */
  @Transactional
  public Contact updateContact(UUID id, String displayName, String phone) {
    var account = load(id);
    var strippedPhone = phone == null || phone.isBlank() ? null : phone.strip();
    account.updateContact(displayName.strip(), strippedPhone);
    return contactOf(account);
  }

  /**
   * The account settings form: name and phone. Same as {@link #updateContact}, except a pro cannot
   * clear their phone, because customers reach them on it.
   *
   * @throws ApiException 400 with a field error on {@code phone} when a pro leaves it blank
   */
  @Transactional
  public Contact updateOwnContact(UUID id, String displayName, String phone) {
    if ((phone == null || phone.isBlank()) && load(id).role() == AccountRole.PROVIDER) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST,
          "Request validation failed",
          Map.of("phone", "Pros need a phone number"));
    }
    return updateContact(id, displayName, phone);
  }

  /**
   * Replaces the account's photo with a new upload and removes the old file. The image is cleaned
   * first, outside any transaction or lock; only the swap itself holds the account row.
   *
   * @throws ApiException 400 when the upload is not a JPEG, PNG or WebP; 413 when over 5 MB
   * @throws IllegalArgumentException when there is no such account
   */
  public Contact replacePhoto(UUID id, byte[] content) {
    var prepared = media.prepare(content);
    return transactions.execute(status -> {
      var account = loadForUpdate(id);
      var previous = account.photoMediaId();
      account.changePhoto(media.store(id, prepared));
      // Flushes the account's new photo before the old row goes: the FK would otherwise null it.
      accounts.flush();
      if (previous != null) {
        media.delete(previous);
      }
      return contactOf(account);
    });
  }

  /** Removes the account's photo and its file; initials show again. Idempotent. */
  @Transactional
  public Contact removePhoto(UUID id) {
    var account = loadForUpdate(id);
    var previous = account.photoMediaId();
    if (previous != null) {
      account.changePhoto(null);
      accounts.flush();
      media.delete(previous);
    }
    return contactOf(account);
  }

  /**
   * Sets a new password after checking the current one. Whether to end other sessions is the
   * caller's concern.
   *
   * @return false, changing nothing, when {@code currentPassword} is wrong
   * @throws ApiException 400 with a field error on {@code newPassword} when it repeats the current
   *     one
   * @throws IllegalArgumentException when there is no such account
   */
  @Transactional
  public boolean changePassword(UUID id, String currentPassword, String newPassword) {
    var account = load(id);
    if (!fitsBcrypt(currentPassword)
        || !passwordEncoder.matches(currentPassword, account.passwordHash())) {
      return false;
    }
    if (currentPassword.equals(newPassword)) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST,
          "Request validation failed",
          Map.of("newPassword", "Choose a password you don’t already use"));
    }
    account.changePasswordHash(passwordEncoder.encode(newPassword));
    return true;
  }

  private Account loadForUpdate(UUID id) {
    return accounts
        .findByIdForUpdate(id)
        .orElseThrow(() -> new IllegalArgumentException("No account " + id));
  }

  private Account load(UUID id) {
    return accounts
        .findById(id)
        .orElseThrow(() -> new IllegalArgumentException("No account " + id));
  }

  private static Contact contactOf(Account account) {
    return new Contact(account.displayName(), account.phone(), account.photoMediaId());
  }

  /** The name, phone and photo shown on a profile. */
  public record Contact(String displayName, String phone, UUID photoMediaId) {}

  /** An account and whether it may currently use SnapServe. */
  public record Standing(AccountSummary account, boolean suspended) {}

  private static Standing standing(Account account) {
    return new Standing(account.toSummary(), account.isSuspended());
  }

  static String normalizeEmail(String email) {
    return email.strip().toLowerCase(Locale.ROOT);
  }

  static boolean fitsBcrypt(String password) {
    return password.getBytes(StandardCharsets.UTF_8).length <= PASSWORD_MAX_BYTES;
  }

  private Account create(String displayName, String email, String password, AccountRole role) {
    var normalizedEmail = normalizeEmail(email);
    if (accounts.findByEmail(normalizedEmail).isPresent()) {
      throw emailTaken();
    }
    var account =
        new Account(normalizedEmail, passwordEncoder.encode(password), role, displayName.strip());
    try {
      // Flush now so a concurrent sign-up with the same email fails here, as a 409.
      return accounts.saveAndFlush(account);
    } catch (DataIntegrityViolationException e) {
      throw emailTaken();
    }
  }

  private static ApiException emailTaken() {
    return new ApiException(HttpStatus.CONFLICT, EMAIL_TAKEN, Map.of("email", EMAIL_TAKEN));
  }
}
