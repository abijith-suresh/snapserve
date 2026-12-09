package com.snapserve.account;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

/**
 * One issued refresh token, stored only as a SHA-256 hash. A token is usable once: rotation marks
 * it rotated and links its replacement, and presenting it again is reuse.
 */
@Entity
@Table(name = "refresh_tokens")
class RefreshToken {

  /** What presenting this token at a given moment means. */
  enum Status {
    /** Valid and unused: rotate it. */
    ACTIVE,
    /** Already rotated: someone is replaying an old token, so the family must be revoked. */
    REUSED,
    /** Past its expiry. */
    EXPIRED,
    /** Its session was ended (logout, reuse, suspension). */
    REVOKED
  }

  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private UUID id;

  @ManyToOne(fetch = FetchType.LAZY, optional = false)
  @JoinColumn(name = "family_id", nullable = false, updatable = false)
  private RefreshTokenFamily family;

  @Column(name = "token_hash", nullable = false, length = 128, updatable = false)
  private String tokenHash;

  @Column(name = "issued_at", nullable = false, updatable = false)
  private Instant issuedAt;

  @Column(name = "expires_at", nullable = false, updatable = false)
  private Instant expiresAt;

  @Column(name = "rotated_at")
  private Instant rotatedAt;

  @Column(name = "replaced_by_id")
  private UUID replacedById;

  protected RefreshToken() {}

  RefreshToken(RefreshTokenFamily family, String tokenHash, Instant issuedAt, Duration ttl) {
    this.family = family;
    this.tokenHash = tokenHash;
    this.issuedAt = issuedAt;
    this.expiresAt = issuedAt.plus(ttl);
  }

  RefreshTokenFamily family() {
    return family;
  }

  UUID id() {
    return id;
  }

  Instant expiresAt() {
    return expiresAt;
  }

  /** Revocation wins over reuse, and reuse over expiry: a replayed token always trips reuse. */
  Status statusAt(Instant now) {
    if (family.isRevoked()) {
      return Status.REVOKED;
    }
    if (rotatedAt != null) {
      return Status.REUSED;
    }
    if (!now.isBefore(expiresAt)) {
      return Status.EXPIRED;
    }
    return Status.ACTIVE;
  }

  /** Marks this token used and points it at its successor, which must already have an id. */
  void rotateTo(RefreshToken successor, Instant at) {
    if (rotatedAt != null) {
      throw new IllegalStateException("Refresh token was already rotated");
    }
    if (successor.family != family) {
      throw new IllegalArgumentException("Successor must belong to the same family");
    }
    rotatedAt = at;
    replacedById = successor.id;
  }

  boolean isRotated() {
    return rotatedAt != null;
  }

  UUID replacedById() {
    return replacedById;
  }
}
