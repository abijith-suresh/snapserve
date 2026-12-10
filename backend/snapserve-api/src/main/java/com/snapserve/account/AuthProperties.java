package com.snapserve.account;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Refresh-token session settings.
 *
 * @param refreshTokenTtl how long an unused refresh token stays valid; each refresh issues a new
 *     one, so an active session slides forward
 * @param refreshCookieName name of the httpOnly cookie carrying the refresh token
 * @param refreshCookieSecure the cookie's Secure flag. Keep it on: browsers accept Secure cookies
 *     from http://localhost, so only a plain-http non-localhost setup would need it off
 */
@ConfigurationProperties(prefix = "app.auth")
public record AuthProperties(
    @DefaultValue("14d") Duration refreshTokenTtl,
    @DefaultValue("snapserve_refresh") String refreshCookieName,
    @DefaultValue("true") boolean refreshCookieSecure) {

  /** The refresh cookie is only ever sent to the auth endpoints. */
  public static final String REFRESH_COOKIE_PATH = "/api/v1/auth";

  public AuthProperties {
    if (refreshTokenTtl.isNegative() || refreshTokenTtl.isZero()) {
      throw new IllegalArgumentException("app.auth.refresh-token-ttl must be positive");
    }
  }
}
