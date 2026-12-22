package com.snapserve.account;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.DynamicUpdate;

/**
 * A person who can log in. The photo is only a reference: the media module owns the file.
 *
 * <p>Updates write only the columns that changed. Otherwise a profile edit that loaded the account
 * before a password reset committed would write the old password hash back.
 */
@Entity
@DynamicUpdate
@Table(name = "accounts")
class Account {

  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private UUID id;

  @Column(nullable = false, length = 320)
  private String email;

  @Column(name = "password_hash", nullable = false)
  private String passwordHash;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, length = 16, updatable = false)
  private AccountRole role;

  @Column(name = "display_name", nullable = false, length = 120)
  private String displayName;

  @Column(length = 32)
  private String phone;

  @Column(name = "photo_media_id")
  private UUID photoMediaId;

  @Column(name = "suspended_at")
  private Instant suspendedAt;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  protected Account() {}

  Account(String email, String passwordHash, AccountRole role, String displayName) {
    this.email = email;
    this.passwordHash = passwordHash;
    this.role = role;
    this.displayName = displayName;
  }

  @PrePersist
  void onCreate() {
    createdAt = Instant.now();
    updatedAt = createdAt;
  }

  @PreUpdate
  void onUpdate() {
    updatedAt = Instant.now();
  }

  UUID id() {
    return id;
  }

  String email() {
    return email;
  }

  String passwordHash() {
    return passwordHash;
  }

  AccountRole role() {
    return role;
  }

  String displayName() {
    return displayName;
  }

  String phone() {
    return phone;
  }

  void updateContact(String displayName, String phone) {
    this.displayName = displayName;
    this.phone = phone;
  }

  UUID photoMediaId() {
    return photoMediaId;
  }

  void changePhoto(UUID mediaId) {
    this.photoMediaId = mediaId;
  }

  void changePasswordHash(String passwordHash) {
    this.passwordHash = passwordHash;
  }

  boolean isSuspended() {
    return suspendedAt != null;
  }

  Instant suspendedAt() {
    return suspendedAt;
  }

  /** Idempotent: the time of the first suspension is kept. */
  void suspend(Instant at) {
    if (suspendedAt == null) {
      suspendedAt = at;
    }
  }

  void reinstate() {
    suspendedAt = null;
  }

  AccountSummary toSummary() {
    return new AccountSummary(id, email, displayName, phone, photoMediaId, role, createdAt);
  }
}
