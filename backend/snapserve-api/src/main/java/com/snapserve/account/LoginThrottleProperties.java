package com.snapserve.account;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Failed-login throttling. Failures are counted per account (normalized email, whether or not the
 * account exists) and per client IP. Reaching a limit within its window locks that key out for
 * {@code lockout}; during a lockout even a correct password is refused.
 *
 * @param maxFailuresPerAccount failures allowed per account within {@code window}
 * @param maxFailuresPerIp failures allowed per client IP within {@code window}
 * @param window how long a failure counts towards a limit
 * @param lockout how long a key stays locked once it reaches its limit
 * @param maxTrackedKeys upper bound on tracked accounts and, separately, on tracked IPs; the least
 *     recently used entry is dropped first, so memory stays bounded under a flood of distinct keys
 */
@ConfigurationProperties(prefix = "app.auth.login-throttle")
public record LoginThrottleProperties(
    @DefaultValue("5") int maxFailuresPerAccount,
    @DefaultValue("20") int maxFailuresPerIp,
    @DefaultValue("15m") Duration window,
    @DefaultValue("15m") Duration lockout,
    @DefaultValue("10000") int maxTrackedKeys) {

  public LoginThrottleProperties {
    if (maxFailuresPerAccount < 1 || maxFailuresPerIp < 1 || maxTrackedKeys < 1) {
      throw new IllegalArgumentException("app.auth.login-throttle limits must be at least 1");
    }
    if (window.isNegative() || window.isZero() || lockout.isNegative() || lockout.isZero()) {
      throw new IllegalArgumentException("app.auth.login-throttle durations must be positive");
    }
  }
}
