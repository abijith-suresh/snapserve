package com.snapserve.account;

import com.snapserve.account.RefreshTokenFamily.RevocationReason;
import com.snapserve.shared.exception.ApiException;
import com.snapserve.shared.security.JwtProperties;
import com.snapserve.shared.security.SecurityConfig;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Sessions: a short-lived access JWT plus a rotating refresh token. Each login starts a token
 * family; every refresh retires the presented token and issues its successor in the same family.
 * Presenting a retired token again revokes the whole family, which logs out both the thief and the
 * victim and forces a fresh login.
 */
@Service
public class AuthService {

  private static final Logger log = LoggerFactory.getLogger(AuthService.class);

  static final String INVALID_CREDENTIALS = "Email or password is incorrect";
  static final String SESSION_ENDED = "Your session has ended. Log in again.";
  static final String SUSPENDED = "This account is suspended. Contact SnapServe support.";

  private final AccountService accounts;
  private final RefreshTokenRepository tokens;
  private final RefreshTokenFamilyRepository families;
  private final JwtEncoder jwtEncoder;
  private final JwtProperties jwtProperties;
  private final AuthProperties authProperties;
  private final LoginThrottle throttle;
  private final PasswordResetTokenRepository resetTokens;
  private final Clock clock;

  AuthService(
      AccountService accounts,
      RefreshTokenRepository tokens,
      RefreshTokenFamilyRepository families,
      JwtEncoder jwtEncoder,
      JwtProperties jwtProperties,
      AuthProperties authProperties,
      LoginThrottle throttle,
      PasswordResetTokenRepository resetTokens,
      Clock clock) {
    this.accounts = accounts;
    this.tokens = tokens;
    this.families = families;
    this.jwtEncoder = jwtEncoder;
    this.jwtProperties = jwtProperties;
    this.authProperties = authProperties;
    this.throttle = throttle;
    this.resetTokens = resetTokens;
    this.clock = clock;
  }

  /** Where a session was started from; stored on the token family for the account's records. */
  public record ClientInfo(String userAgent, String ipAddress) {}

  /**
   * A started or refreshed session. {@code refreshToken} is the raw token, returned once for the
   * cookie and never stored.
   */
  public record Session(
      AccountSummary account,
      String accessToken,
      Duration accessTokenTtl,
      String refreshToken,
      Duration refreshTokenTtl) {}

  /** A refresh or logout presented a token that cannot continue a session. */
  public static class SessionEndedException extends ApiException {
    SessionEndedException() {
      super(HttpStatus.UNAUTHORIZED, SESSION_ENDED);
    }
  }

  @Transactional
  public Session register(
      String displayName, String email, String password, AccountRole role, ClientInfo client) {
    var account = accounts.register(displayName, email, password, role);
    return startSession(account, client);
  }

  /**
   * @throws ApiException 429 while the account or client IP is throttled (even for a correct
   *     password); 401 with one message for unknown email and wrong password; 403 for a suspended
   *     account, only once the password is proven correct
   */
  @Transactional
  public Session login(String email, String password, ClientInfo client) {
    var key = AccountService.normalizeEmail(email);
    throttle.acquire(key, client.ipAddress());
    Optional<AccountService.Standing> standing;
    try {
      standing = accounts.authenticate(email, password);
    } catch (RuntimeException e) {
      throttle.release(key, client.ipAddress());
      throw e;
    }
    if (standing.isEmpty()) {
      throttle.recordFailure(key, client.ipAddress());
      throw new ApiException(HttpStatus.UNAUTHORIZED, INVALID_CREDENTIALS);
    }
    throttle.recordSuccess(key, client.ipAddress());
    if (standing.get().suspended()) {
      throw new ApiException(HttpStatus.FORBIDDEN, SUSPENDED);
    }
    return startSession(standing.get().account(), client);
  }

  /**
   * Changes the password and ends every session of the account, this device's included, then starts
   * a fresh one here so the person who just proved their password stays signed in. The access token
   * does not say which session it belongs to, so "everyone but this device" is done as "everyone,
   * then this device again". Other devices' access tokens stay valid until they expire (at most the
   * access-token TTL) but can no longer be refreshed.
   *
   * <p>A wrong current password counts against the same throttle as a failed login, so a stolen
   * access token cannot be used to guess the password.
   *
   * @throws ApiException 400 with a field error on {@code currentPassword} when it is wrong; 429
   *     while throttled
   */
  @Transactional
  public Session changePassword(
      UUID accountId, String currentPassword, String newPassword, ClientInfo client) {
    var standing = accounts.findForUpdate(accountId).orElseThrow(SessionEndedException::new);
    // An access token outlives a suspension by minutes; it must not buy a new session.
    if (standing.suspended()) {
      throw new ApiException(HttpStatus.FORBIDDEN, SUSPENDED);
    }
    var key = AccountService.normalizeEmail(standing.account().email());
    throttle.acquire(key, client.ipAddress());
    boolean changed;
    try {
      changed = accounts.changePassword(accountId, currentPassword, newPassword);
    } catch (RuntimeException e) {
      throttle.release(key, client.ipAddress());
      throw e;
    }
    if (!changed) {
      throttle.recordFailure(key, client.ipAddress());
      throw new ApiException(
          HttpStatus.BAD_REQUEST,
          "Request validation failed",
          Map.of("currentPassword", "That isn’t your current password"));
    }
    throttle.recordSuccess(key, client.ipAddress());
    families.revokeAllLive(accountId, clock.instant(), RevocationReason.PASSWORD_CHANGED);
    // An emailed link from before must not undo the new password.
    resetTokens.deleteAllOf(accountId);
    return startSession(standing.account(), client);
  }

  /**
   * Swaps a refresh token for a new access token and a new refresh token. The revocation done on
   * reuse or suspension must survive the 401, hence {@code noRollbackFor}.
   */
  @Transactional(noRollbackFor = SessionEndedException.class)
  public Session refresh(String rawToken) {
    if (rawToken == null || rawToken.isBlank()) {
      throw new SessionEndedException();
    }
    var now = clock.instant();
    var token =
        tokens
            .findByHashForUpdate(SecureTokens.hash(rawToken))
            .orElseThrow(SessionEndedException::new);
    var family = token.family();
    switch (token.statusAt(now)) {
      case ACTIVE -> {}
      case REUSED -> {
        family.revoke(RevocationReason.REUSE_DETECTED, now);
        log.warn(
            "Refresh token reuse detected; revoked session family {} of account {}",
            family.id(),
            family.accountId());
        throw new SessionEndedException();
      }
      case EXPIRED, REVOKED -> throw new SessionEndedException();
    }
    var standing = accounts.find(family.accountId()).orElseThrow(SessionEndedException::new);
    if (standing.suspended()) {
      family.revoke(RevocationReason.ACCOUNT_SUSPENDED, now);
      throw new SessionEndedException();
    }
    var account = standing.account();

    var rawSuccessor = SecureTokens.newToken();
    var successor = tokens.save(newToken(family, rawSuccessor, now));
    token.rotateTo(successor, now);
    family.touch(now);
    return session(account, rawSuccessor);
  }

  /** Ends the session the token belongs to. Unknown, expired or missing tokens are ignored. */
  @Transactional
  public void logout(String rawToken) {
    if (rawToken == null || rawToken.isBlank()) {
      return;
    }
    tokens
        .findByHashForUpdate(SecureTokens.hash(rawToken))
        .ifPresent(token -> token.family().revoke(RevocationReason.LOGOUT, clock.instant()));
  }

  private Session startSession(AccountSummary account, ClientInfo client) {
    var now = clock.instant();
    var family =
        families.save(new RefreshTokenFamily(account.id(), client.userAgent(), client.ipAddress()));
    var rawToken = SecureTokens.newToken();
    tokens.save(newToken(family, rawToken, now));
    return session(account, rawToken);
  }

  private RefreshToken newToken(RefreshTokenFamily family, String rawToken, Instant now) {
    return new RefreshToken(
        family, SecureTokens.hash(rawToken), now, authProperties.refreshTokenTtl());
  }

  private Session session(AccountSummary account, String rawRefreshToken) {
    return new Session(
        account,
        accessToken(account),
        jwtProperties.accessTokenTtl(),
        rawRefreshToken,
        authProperties.refreshTokenTtl());
  }

  private String accessToken(AccountSummary account) {
    var now = clock.instant();
    var claims =
        JwtClaimsSet.builder()
            .subject(account.id().toString())
            .issuedAt(now)
            .expiresAt(now.plus(jwtProperties.accessTokenTtl()))
            .claim(SecurityConfig.ROLE_CLAIM, account.role().name())
            .build();
    var header = JwsHeader.with(MacAlgorithm.HS512).build();
    return jwtEncoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
  }
}
