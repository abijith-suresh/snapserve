package com.snapserve.shared.security;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * HS512 signing secret for access tokens, and how long an access token lives.
 *
 * @param secret at least 64 bytes, the HS512 key size
 * @param accessTokenTtl access token lifetime; short, because access tokens cannot be revoked
 */
@ConfigurationProperties(prefix = "security.jwt")
public record JwtProperties(String secret, @DefaultValue("15m") Duration accessTokenTtl) {

  public JwtProperties {
    if (secret == null || secret.isBlank()) {
      throw new IllegalArgumentException("security.jwt.secret must be configured");
    }
    if (secret.getBytes(StandardCharsets.UTF_8).length < 64) {
      throw new IllegalArgumentException("security.jwt.secret must be at least 64 bytes");
    }
    if (accessTokenTtl.isNegative() || accessTokenTtl.isZero()) {
      throw new IllegalArgumentException("security.jwt.access-token-ttl must be positive");
    }
  }
}
