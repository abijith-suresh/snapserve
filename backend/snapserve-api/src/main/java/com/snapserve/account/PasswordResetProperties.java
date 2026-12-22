package com.snapserve.account;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Forgotten-password settings. Requests for a link are counted per email (whether or not it has an
 * account) and per client IP; reaching a limit within {@code window} refuses further requests for
 * that key for the same time.
 *
 * @param tokenTtl how long an emailed link works
 * @param maxRequestsPerEmail links that may be asked for one address within the window
 * @param maxRequestsPerIp links one client IP may ask for within the window
 * @param window how long a request counts, and how long a key stays refused at its limit
 */
@ConfigurationProperties(prefix = "app.auth.password-reset")
public record PasswordResetProperties(
    @DefaultValue("30m") Duration tokenTtl,
    @DefaultValue("3") int maxRequestsPerEmail,
    @DefaultValue("10") int maxRequestsPerIp,
    @DefaultValue("15m") Duration window) {

  public PasswordResetProperties {
    if (tokenTtl.isNegative() || tokenTtl.isZero() || window.isNegative() || window.isZero()) {
      throw new IllegalArgumentException("app.auth.password-reset durations must be positive");
    }
    if (maxRequestsPerEmail < 1 || maxRequestsPerIp < 1) {
      throw new IllegalArgumentException("app.auth.password-reset limits must be at least 1");
    }
  }
}
