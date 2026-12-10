package com.snapserve.account;

import com.snapserve.shared.exception.ApiException;
import java.nio.charset.StandardCharsets;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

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

  /** Compared against when the email is unknown, so both failure paths cost one BCrypt check. */
  private final String timingDummyHash;

  AccountService(
      AccountRepository accounts,
      CustomerProfileRepository customerProfiles,
      ApplicationEventPublisher events,
      PasswordEncoder passwordEncoder) {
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
   */
  @Transactional(readOnly = true)
  public Optional<Standing> authenticate(String email, String password) {
    if (!fitsBcrypt(password)) {
      passwordEncoder.matches("", timingDummyHash);
      return Optional.empty();
    }
    var account = accounts.findByEmail(normalizeEmail(email));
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

  /** The name and phone shown on a profile; empty when there is no such account. */
  @Transactional(readOnly = true)
  public Optional<Contact> contact(UUID id) {
    return accounts
        .findById(id)
        .map(account -> new Contact(account.displayName(), account.phone()));
  }

  /**
   * Replaces an account's display name and phone. Surrounding whitespace is dropped; a blank phone
   * clears it.
   *
   * @throws IllegalArgumentException when there is no such account
   */
  @Transactional
  public Contact updateContact(UUID id, String displayName, String phone) {
    var account =
        accounts.findById(id).orElseThrow(() -> new IllegalArgumentException("No account " + id));
    var strippedPhone = phone == null || phone.isBlank() ? null : phone.strip();
    account.updateContact(displayName.strip(), strippedPhone);
    return new Contact(account.displayName(), account.phone());
  }

  /** The name and phone shown on a profile. */
  public record Contact(String displayName, String phone) {}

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
