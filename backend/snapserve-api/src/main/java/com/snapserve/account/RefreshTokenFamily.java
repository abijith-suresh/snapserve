package com.snapserve.account;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.DynamicUpdate;

/**
 * One login session on one device: the chain of refresh tokens issued since that login. Revoking
 * the family ends the session, whichever of its tokens is presented next.
 *
 * <p>Updates write only the columns that changed. A refresh records its use on a family it did not
 * lock, and must not clear a revocation that landed in between.
 */
@Entity
@DynamicUpdate
@Table(name = "refresh_token_families")
class RefreshTokenFamily {

  /** Why a session ended. Stored in {@code revoked_reason}. */
  enum RevocationReason {
    LOGOUT,
    REUSE_DETECTED,
    ACCOUNT_SUSPENDED,
    PASSWORD_CHANGED
  }

  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private UUID id;

  @Column(name = "account_id", nullable = false, updatable = false)
  private UUID accountId;

  @Column(name = "user_agent", length = 512)
  private String userAgent;

  @Column(name = "ip_address", length = 45)
  private String ipAddress;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @Column(name = "last_used_at")
  private Instant lastUsedAt;

  @Column(name = "revoked_at")
  private Instant revokedAt;

  @Enumerated(EnumType.STRING)
  @Column(name = "revoked_reason", length = 32)
  private RevocationReason revokedReason;

  protected RefreshTokenFamily() {}

  RefreshTokenFamily(UUID accountId, String userAgent, String ipAddress) {
    this.accountId = accountId;
    this.userAgent = truncate(userAgent, 512);
    this.ipAddress = truncate(ipAddress, 45);
  }

  @PrePersist
  void onCreate() {
    if (createdAt == null) {
      createdAt = Instant.now();
    }
  }

  UUID id() {
    return id;
  }

  UUID accountId() {
    return accountId;
  }

  boolean isRevoked() {
    return revokedAt != null;
  }

  /** Ends the session. Idempotent: the first revocation's time and reason are kept. */
  void revoke(RevocationReason reason, Instant at) {
    if (revokedAt == null) {
      revokedAt = at;
      revokedReason = reason;
    }
  }

  void touch(Instant at) {
    lastUsedAt = at;
  }

  private static String truncate(String value, int max) {
    return value == null || value.length() <= max ? value : value.substring(0, max);
  }
}
