package com.snapserve.provider;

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
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * A service a pro offers, in one category. {@code price} is the fixed price for FIXED and the
 * hourly rate for HOURLY. The category is referenced by id only: the catalog module owns it.
 * Validation lives in {@link OfferingService}; the table's CHECKs are the backstop.
 */
@Entity
@Table(name = "service_offerings")
class ServiceOffering {

  /** All amounts are INR in v1. */
  static final String CURRENCY = "INR";

  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private UUID id;

  @Column(name = "provider_id", nullable = false, updatable = false)
  private UUID providerId;

  @Column(name = "category_id", nullable = false)
  private UUID categoryId;

  @Column(nullable = false, length = 120)
  private String title;

  @Column(columnDefinition = "text")
  private String description;

  @Enumerated(EnumType.STRING)
  @Column(name = "pricing_type", nullable = false, length = 8)
  private PricingType pricingType;

  @Column(nullable = false, precision = 12, scale = 2)
  private BigDecimal price;

  // CHAR(3), not VARCHAR: map the JDBC type explicitly so schema validation matches.
  @JdbcTypeCode(SqlTypes.CHAR)
  @Column(nullable = false, length = 3, updatable = false)
  private String currency = CURRENCY;

  @Column(name = "duration_minutes")
  private Integer durationMinutes;

  @Column(name = "minimum_duration_minutes")
  private Integer minimumDurationMinutes;

  @Column(nullable = false)
  private boolean active = true;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  protected ServiceOffering() {}

  ServiceOffering(UUID providerId, OfferingState state) {
    this.providerId = providerId;
    apply(state);
  }

  /** Replaces every editable field with an already validated state. */
  void apply(OfferingState state) {
    this.categoryId = state.categoryId();
    this.title = state.title();
    this.description = state.description();
    this.pricingType = state.pricingType();
    // Always two decimals, so every response reads the same way (499.00, 499.50).
    this.price = state.price().setScale(2, RoundingMode.UNNECESSARY);
    this.durationMinutes = state.durationMinutes();
    this.minimumDurationMinutes = state.minimumDurationMinutes();
    this.active = state.active();
  }

  OfferingState state() {
    return new OfferingState(
        categoryId,
        title,
        description,
        pricingType,
        price,
        durationMinutes,
        minimumDurationMinutes,
        active);
  }

  UUID id() {
    return id;
  }

  UUID providerId() {
    return providerId;
  }

  String currency() {
    return currency;
  }

  Instant createdAt() {
    return createdAt;
  }

  Instant updatedAt() {
    return updatedAt;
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
}
