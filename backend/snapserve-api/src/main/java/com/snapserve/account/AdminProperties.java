package com.snapserve.account;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * The first admin, created at startup when no admin exists yet. Leave {@code email} empty to skip.
 *
 * @param email ADMIN_EMAIL
 * @param password ADMIN_PASSWORD; same policy as sign-up
 * @param displayName ADMIN_NAME
 */
@ConfigurationProperties(prefix = "app.admin")
public record AdminProperties(
    String email, String password, @DefaultValue("SnapServe admin") String displayName) {

  boolean configured() {
    return email != null && !email.isBlank();
  }
}
