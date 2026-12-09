package com.snapserve.account;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PostLoad;
import jakarta.persistence.PostPersist;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import jakarta.persistence.Transient;
import java.time.Instant;
import java.util.UUID;
import org.springframework.data.domain.Persistable;

/**
 * A customer's profile, created with the account at sign-up. The saved address columns are mapped
 * when the profile-editing slice needs them; {@code account_role} keeps its database default.
 */
@Entity
@Table(name = "customer_profiles")
class CustomerProfile implements Persistable<UUID> {

  @Id
  @Column(name = "account_id")
  private UUID accountId;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Transient private boolean isNew = true;

  protected CustomerProfile() {}

  CustomerProfile(UUID accountId) {
    this.accountId = accountId;
  }

  @Override
  public UUID getId() {
    return accountId;
  }

  @Override
  public boolean isNew() {
    return isNew;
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

  @PostLoad
  @PostPersist
  void markPersisted() {
    isNew = false;
  }
}
