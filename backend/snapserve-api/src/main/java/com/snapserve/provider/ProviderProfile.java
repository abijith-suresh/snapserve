package com.snapserve.provider;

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
 * A pro's profile. Created empty at sign-up; onboarding (#18) fills it in. {@code account_role} is
 * left to its database default, which pins the row to a PROVIDER account.
 */
@Entity
@Table(name = "provider_profiles")
class ProviderProfile implements Persistable<UUID> {

  @Id
  @Column(name = "account_id")
  private UUID accountId;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Transient private boolean isNew = true;

  protected ProviderProfile() {}

  ProviderProfile(UUID accountId) {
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
