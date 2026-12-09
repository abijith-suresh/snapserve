package com.snapserve.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.snapserve.account.RefreshToken.Status;
import com.snapserve.account.RefreshTokenFamily.RevocationReason;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** Rotation and reuse rules, without a database. */
class RefreshTokenTest {

  private static final Instant T0 = Instant.parse("2030-01-01T10:00:00Z");
  private static final Duration TTL = Duration.ofDays(14);

  private final RefreshTokenFamily family = new RefreshTokenFamily(UUID.randomUUID(), "ua", "::1");

  @Test
  void freshTokenIsActiveUntilItExpires() {
    var token = token();
    assertThat(token.statusAt(T0)).isEqualTo(Status.ACTIVE);
    assertThat(token.statusAt(T0.plus(TTL).minusMillis(1))).isEqualTo(Status.ACTIVE);
    assertThat(token.statusAt(T0.plus(TTL))).isEqualTo(Status.EXPIRED);
  }

  @Test
  void rotatedTokenIsReuseEvenAfterExpiry() {
    var token = token();
    token.rotateTo(token(), T0.plusSeconds(60));

    assertThat(token.statusAt(T0.plusSeconds(61))).isEqualTo(Status.REUSED);
    assertThat(token.statusAt(T0.plus(TTL).plusSeconds(1))).isEqualTo(Status.REUSED);
  }

  @Test
  void revokedFamilyWinsOverEverything() {
    var rotated = token();
    var successor = token();
    rotated.rotateTo(successor, T0);
    family.revoke(RevocationReason.REUSE_DETECTED, T0.plusSeconds(5));

    assertThat(rotated.statusAt(T0.plusSeconds(6))).isEqualTo(Status.REVOKED);
    assertThat(successor.statusAt(T0.plusSeconds(6))).isEqualTo(Status.REVOKED);
  }

  @Test
  void aTokenRotatesOnlyOnce() {
    var token = token();
    token.rotateTo(token(), T0);
    assertThatThrownBy(() -> token.rotateTo(token(), T0)).isInstanceOf(IllegalStateException.class);
  }

  @Test
  void successorMustBeInTheSameFamily() {
    var otherFamily = new RefreshTokenFamily(UUID.randomUUID(), null, null);
    var stranger = new RefreshToken(otherFamily, "hash", T0, TTL);
    assertThatThrownBy(() -> token().rotateTo(stranger, T0))
        .isInstanceOf(IllegalArgumentException.class);
  }

  @Test
  void revocationIsIdempotent() {
    var token = token();
    family.revoke(RevocationReason.LOGOUT, T0);
    family.revoke(RevocationReason.REUSE_DETECTED, T0.plusSeconds(1));
    assertThat(token.statusAt(T0.plusSeconds(2))).isEqualTo(Status.REVOKED);
  }

  private RefreshToken token() {
    return new RefreshToken(family, SecureTokens.hash(SecureTokens.newToken()), T0, TTL);
  }
}
