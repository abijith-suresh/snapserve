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
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Persistable;

/**
 * A customer's profile, created with the account at sign-up: the service address they last booked
 * with, so the next booking can start from it. {@code account_role} keeps its database default.
 */
@Entity
@Table(name = "customer_profiles")
class CustomerProfile implements Persistable<UUID> {

  @Id
  @Column(name = "account_id")
  private UUID accountId;

  @Column(name = "address_line1", length = 200)
  private String addressLine1;

  @Column(name = "address_line2", length = 200)
  private String addressLine2;

  @Column(name = "address_city", length = 80)
  private String addressCity;

  @Column(name = "address_postal_code", length = 16)
  private String addressPostalCode;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  @Transient private boolean isNew = true;

  protected CustomerProfile() {}

  CustomerProfile(UUID accountId) {
    this.accountId = accountId;
  }

  /** The saved address; empty until one is saved. */
  Optional<CustomerAddress> address() {
    return addressLine1 == null
        ? Optional.empty()
        : Optional.of(
            new CustomerAddress(addressLine1, addressLine2, addressCity, addressPostalCode));
  }

  void saveAddress(CustomerAddress address) {
    this.addressLine1 = address.line1();
    this.addressLine2 = address.line2();
    this.addressCity = address.city();
    this.addressPostalCode = address.postalCode();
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
