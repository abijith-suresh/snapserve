package com.snapserve.account;

import com.snapserve.account.RefreshTokenFamily.RevocationReason;
import com.snapserve.notification.Email;
import com.snapserve.notification.Mailer;
import com.snapserve.shared.BackgroundExecutor;
import com.snapserve.shared.PublicUrlProperties;
import com.snapserve.shared.exception.ApiException;
import jakarta.annotation.PreDestroy;
import java.time.Clock;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Forgotten passwords: an emailed single-use link, then a new password that ends every session
 * (access tokens already issued lapse on their own).
 *
 * <p>Asking for a link must not reveal whether an account exists, so {@link #requestReset} only
 * counts the request and hands it to a background thread; the lookup, the token and the email all
 * happen after the caller has its answer. A suspended account gets nothing: it cannot log in with
 * any password, so a link would only mislead.
 */
@Service
public class PasswordResetService {

  private static final Logger log = LoggerFactory.getLogger(PasswordResetService.class);

  static final String INVALID_LINK =
      "This reset link is invalid or has expired. Ask for a new one.";
  static final String THROTTLED = "Too many reset requests. Try again later.";

  private final AccountRepository accounts;
  private final PasswordResetTokenRepository tokens;
  private final RefreshTokenFamilyRepository families;
  private final PasswordEncoder passwordEncoder;
  private final LoginThrottle loginThrottle;
  private final LoginThrottle requestThrottle;
  private final PasswordResetProperties properties;
  private final PublicUrlProperties publicUrl;
  private final Mailer mailer;
  private final Clock clock;
  private final TransactionTemplate transactions;
  // One thread, so requests are handled in the order they arrived.
  private final BackgroundExecutor executor = new BackgroundExecutor("password-reset", 1, 100);

  PasswordResetService(
      AccountRepository accounts,
      PasswordResetTokenRepository tokens,
      RefreshTokenFamilyRepository families,
      PasswordEncoder passwordEncoder,
      LoginThrottle loginThrottle,
      PasswordResetProperties properties,
      PublicUrlProperties publicUrl,
      Mailer mailer,
      Clock clock,
      PlatformTransactionManager transactionManager) {
    this.accounts = accounts;
    this.tokens = tokens;
    this.families = families;
    this.passwordEncoder = passwordEncoder;
    this.loginThrottle = loginThrottle;
    this.requestThrottle =
        new LoginThrottle(
            new LoginThrottleProperties(
                properties.maxRequestsPerEmail(),
                properties.maxRequestsPerIp(),
                properties.window(),
                properties.window(),
                10_000),
            clock,
            THROTTLED);
    this.properties = properties;
    this.publicUrl = publicUrl;
    this.mailer = mailer;
    this.clock = clock;
    this.transactions = new TransactionTemplate(transactionManager);
  }

  /**
   * Asks for a reset link to be emailed, if the address has an account. Returns at once and the
   * same way either way.
   *
   * @throws ApiException 429 while the address or the client IP has asked too often, whether or not
   *     the account exists
   */
  public void requestReset(String email, String ipAddress) {
    var address = AccountService.normalizeEmail(email);
    requestThrottle.acquire(address, ipAddress);
    // Every request counts, so the login throttle's "failure" is simply "one request" here.
    requestThrottle.recordFailure(address, ipAddress);
    executor.execute(() -> sendLink(address));
  }

  /**
   * Sets a new password with an emailed token, ends every session of the account and lifts its
   * login lockout. The lockout guards the old password, and whoever got here holds the mailbox; the
   * per-IP limit stays.
   *
   * @throws ApiException 410 with one message for an unknown, used, replaced or expired token
   */
  @Transactional
  public void reset(String token, String newPassword) {
    var hash = SecureTokens.hash(token);
    var accountId = tokens.findAccountId(hash).orElseThrow(PasswordResetService::invalidLink);
    // Account first, then token: the same order as issuing a link, so the two cannot deadlock.
    var account =
        accounts.findByIdForUpdate(accountId).orElseThrow(PasswordResetService::invalidLink);
    var now = clock.instant();
    if (account.isSuspended() || tokens.consume(hash, now) == 0) {
      throw invalidLink();
    }
    account.changePasswordHash(passwordEncoder.encode(newPassword));
    var email = AccountService.normalizeEmail(account.email());
    families.revokeAllLive(accountId, now, RevocationReason.PASSWORD_CHANGED);
    TransactionSynchronizationManager.registerSynchronization(
        new TransactionSynchronization() {
          @Override
          public void afterCommit() {
            loginThrottle.forget(email);
          }
        });
  }

  private void sendLink(String address) {
    try {
      transactions.executeWithoutResult(status -> issueLink(address));
    } catch (RuntimeException e) {
      // The type only: a database error can quote the address.
      log.warn("Could not issue a password reset link: {}", e.getClass().getSimpleName());
    }
  }

  private void issueLink(String address) {
    var now = clock.instant();
    // Expired links are swept here, the only place new ones are made.
    tokens.deleteExpired(now);
    var account =
        accounts
            .findByEmail(address)
            .flatMap(found -> accounts.findByIdForUpdate(found.id()))
            .filter(found -> !found.isSuspended());
    if (account.isEmpty()) {
      return;
    }
    var id = account.get().id();
    // A new link replaces any older one.
    tokens.deleteAllOf(id);
    var token = SecureTokens.newToken();
    tokens.save(new PasswordResetToken(id, SecureTokens.hash(token), now, properties.tokenTtl()));
    mailer.send(resetEmail(account.get(), token));
  }

  private Email resetEmail(Account account, String token) {
    var minutes = properties.tokenTtl().toMinutes();
    // In the fragment, the token never reaches a server log or a Referer header.
    var link = publicUrl.link("/reset-password#token=" + token);
    return new Email(
        "password-reset",
        account.email(),
        "Reset your SnapServe password",
        "Choose a new password",
        List.of(
            "Hi " + account.displayName() + ",",
            "Someone asked to reset the password for your SnapServe account. If that was you,"
                + " choose a new one with the button below."),
        new Email.Action("Choose a new password", link),
        "The link works once, for "
            + minutes
            + " minutes. If you didn’t ask for it, you can ignore this email and your password"
            + " stays the same.");
  }

  private static ApiException invalidLink() {
    return new ApiException(HttpStatus.GONE, INVALID_LINK);
  }

  @PreDestroy
  void shutdown() {
    executor.close();
  }
}
