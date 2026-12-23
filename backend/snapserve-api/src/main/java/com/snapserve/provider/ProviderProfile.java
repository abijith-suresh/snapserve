package com.snapserve.provider;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.PostLoad;
import jakarta.persistence.PostPersist;
import jakarta.persistence.PrePersist;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import jakarta.persistence.Transient;
import java.time.Instant;
import java.util.Collection;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;
import org.springframework.data.domain.Persistable;

/**
 * A pro's profile. Created empty at sign-up; onboarding fills it in. The name and phone live on the
 * account (every role has them), so they belong to the account module. {@code account_role} is left
 * to its database default, which pins the row to a PROVIDER account. Cities are referenced by id
 * only: the catalog module owns them.
 */
@Entity
@Table(name = "provider_profiles")
class ProviderProfile implements Persistable<UUID> {

  @Id
  @Column(name = "account_id")
  private UUID accountId;

  @Column(length = 160)
  private String headline;

  @Column(columnDefinition = "text")
  private String bio;

  @Column(name = "years_experience")
  private Integer yearsExperience;

  @Column(name = "onboarding_completed_at")
  private Instant onboardingCompletedAt;

  // The admin's decision is read-only here, so saving a pro's own edit can't undo one made
  // meanwhile. ProviderApprovalService writes it, under the pro's row lock.
  @Column(name = "approved_at", insertable = false, updatable = false)
  private Instant approvedAt;

  @Column(name = "sent_back_at", insertable = false, updatable = false)
  private Instant sentBackAt;

  @Column(name = "sent_back_reason", insertable = false, updatable = false)
  private String sentBackReason;

  @ElementCollection
  @CollectionTable(name = "provider_cities", joinColumns = @JoinColumn(name = "provider_id"))
  @Column(name = "city_id", nullable = false)
  private Set<UUID> cityIds = new HashSet<>();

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

  String headline() {
    return headline;
  }

  String bio() {
    return bio;
  }

  Integer yearsExperience() {
    return yearsExperience;
  }

  Set<UUID> cityIds() {
    return Set.copyOf(cityIds);
  }

  boolean isApproved() {
    return approvedAt != null;
  }

  /** Null until onboarding is complete: there is nothing to review yet. */
  ApprovalStatus approvalStatus() {
    if (!isOnboardingComplete()) {
      return null;
    }
    if (isApproved()) {
      return ApprovalStatus.APPROVED;
    }
    return sentBackAt == null ? ApprovalStatus.UNDER_REVIEW : ApprovalStatus.SENT_BACK;
  }

  /** Why the profile was sent back; null unless it is. */
  String sentBackReason() {
    return sentBackReason;
  }

  Instant createdAt() {
    return createdAt;
  }

  boolean isOnboardingComplete() {
    return onboardingCompletedAt != null;
  }

  void update(String headline, String bio, Integer yearsExperience, Collection<UUID> cityIds) {
    this.headline = headline;
    this.bio = bio;
    this.yearsExperience = yearsExperience;
    this.cityIds.clear();
    this.cityIds.addAll(cityIds);
    // A collection-only change does not dirty the row, so bump the timestamp explicitly.
    this.updatedAt = Instant.now();
  }

  /** Onboarding completes once and stays complete; later edits never send a pro back to it. */
  void completeOnboarding(Instant now) {
    if (onboardingCompletedAt == null) {
      onboardingCompletedAt = now;
    }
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
