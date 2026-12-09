package com.snapserve.account;

import com.snapserve.shared.exception.ApiException;
import java.util.Optional;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

/**
 * Creates the first admin from {@link AdminProperties} on startup. Sign-up can never create an
 * admin, so this is the only way in. Does nothing once any admin exists, so restarting (or changing
 * the variables later) never creates a second one or resets a password.
 */
@Component
class AdminBootstrap implements ApplicationRunner {

  private static final Logger log = LoggerFactory.getLogger(AdminBootstrap.class);

  private final AccountService accounts;
  private final AdminProperties properties;

  AdminBootstrap(AccountService accounts, AdminProperties properties) {
    this.accounts = accounts;
    this.properties = properties;
  }

  @Override
  public void run(ApplicationArguments args) {
    if (!properties.configured()) {
      log.info("ADMIN_EMAIL is not set; skipping first-admin bootstrap");
      return;
    }
    validate();
    Optional<AccountSummary> created;
    try {
      created =
          accounts.createFirstAdmin(
              properties.displayName(), properties.email(), properties.password());
    } catch (ApiException e) {
      throw new IllegalStateException(
          "ADMIN_EMAIL already belongs to a customer or pro account; choose another email", e);
    }
    created.ifPresentOrElse(
        admin -> log.info("Created the first admin account {}", admin.email()),
        () -> log.info("An admin account already exists; skipping first-admin bootstrap"));
  }

  /** A misconfigured admin should stop startup loudly rather than leave the app without one. */
  private void validate() {
    var password = properties.password();
    if (password == null || password.isBlank()) {
      throw new IllegalStateException("ADMIN_PASSWORD must be set when ADMIN_EMAIL is set");
    }
    if (password.length() < AccountService.PASSWORD_MIN_LENGTH
        || !AccountService.fitsBcrypt(password)) {
      throw new IllegalStateException(
          "ADMIN_PASSWORD must be "
              + AccountService.PASSWORD_MIN_LENGTH
              + " to "
              + AccountService.PASSWORD_MAX_BYTES
              + " bytes long");
    }
    if (properties.displayName() == null || properties.displayName().isBlank()) {
      throw new IllegalStateException("ADMIN_NAME must not be blank");
    }
  }
}
