package com.snapserve.booking;

import com.snapserve.provider.PricingType;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/**
 * An appointment a customer asked a pro for. The service, the price and the address are copies
 * taken when the booking is made, so later edits to the pro's service or the customer's profile
 * never change it; {@code offeringId} is kept only to link back.
 *
 * <p>Decline, cancellation and the other transitions' columns are mapped with booking management
 * (#38); until then they keep their database defaults.
 */
@Entity
@Table(name = "bookings")
class Booking {

  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private UUID id;

  @Column(name = "customer_id", nullable = false, updatable = false)
  private UUID customerId;

  @Column(name = "provider_id", nullable = false, updatable = false)
  private UUID providerId;

  @Column(name = "offering_id", nullable = false, updatable = false)
  private UUID offeringId;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, length = 16)
  private BookingStatus status;

  @Column(name = "scheduled_start", nullable = false, updatable = false)
  private Instant scheduledStart;

  @Column(name = "scheduled_end", nullable = false, updatable = false)
  private Instant scheduledEnd;

  @Column(name = "offering_title", nullable = false, length = 120, updatable = false)
  private String offeringTitle;

  @Column(name = "category_slug", nullable = false, length = 64, updatable = false)
  private String categorySlug;

  @Column(name = "category_name", nullable = false, length = 80, updatable = false)
  private String categoryName;

  @Enumerated(EnumType.STRING)
  @Column(name = "pricing_type", nullable = false, length = 8, updatable = false)
  private PricingType pricingType;

  @Column(name = "unit_price", nullable = false, precision = 12, scale = 2, updatable = false)
  private BigDecimal unitPrice;

  @Column(name = "duration_minutes", nullable = false, updatable = false)
  private int durationMinutes;

  @Column(name = "agreed_price", nullable = false, precision = 12, scale = 2, updatable = false)
  private BigDecimal agreedPrice;

  // CHAR(3), not VARCHAR: map the JDBC type explicitly so schema validation matches.
  @JdbcTypeCode(SqlTypes.CHAR)
  @Column(nullable = false, length = 3, updatable = false)
  private String currency;

  @Column(name = "service_address_line1", nullable = false, length = 200, updatable = false)
  private String addressLine1;

  @Column(name = "service_address_line2", length = 200, updatable = false)
  private String addressLine2;

  @Column(name = "service_city", nullable = false, length = 80, updatable = false)
  private String city;

  @Column(name = "service_postal_code", nullable = false, length = 16, updatable = false)
  private String postalCode;

  @Column(name = "customer_note", columnDefinition = "text", updatable = false)
  private String customerNote;

  @Version
  @Column(nullable = false)
  private long version;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @Column(name = "updated_at", nullable = false)
  private Instant updatedAt;

  protected Booking() {}

  /**
   * A new request. Every argument is already validated by {@link BookingService}.
   *
   * @param now the service clock's time, which the booking records as its creation
   */
  static Booking request(
      Instant now,
      UUID customerId,
      UUID providerId,
      Snapshot.Service service,
      Instant start,
      int durationMinutes,
      BigDecimal agreedPrice,
      Snapshot.Address address,
      String customerNote) {
    var booking = new Booking();
    booking.customerId = customerId;
    booking.providerId = providerId;
    booking.offeringId = service.offeringId();
    booking.status = BookingStatus.REQUESTED;
    booking.scheduledStart = start;
    booking.scheduledEnd = start.plusSeconds(durationMinutes * 60L);
    booking.offeringTitle = service.title();
    booking.categorySlug = service.categorySlug();
    booking.categoryName = service.categoryName();
    booking.pricingType = service.pricingType();
    booking.unitPrice = service.unitPrice();
    booking.currency = service.currency();
    booking.durationMinutes = durationMinutes;
    booking.agreedPrice = agreedPrice;
    booking.addressLine1 = address.line1();
    booking.addressLine2 = address.line2();
    booking.city = address.city();
    booking.postalCode = address.postalCode();
    booking.customerNote = customerNote;
    booking.createdAt = now;
    booking.updatedAt = now;
    return booking;
  }

  /** The booking as plain values, for views and events. */
  Snapshot snapshot() {
    return new Snapshot(
        id,
        customerId,
        providerId,
        status,
        scheduledStart,
        scheduledEnd,
        durationMinutes,
        new Snapshot.Service(
            offeringId,
            offeringTitle,
            categorySlug,
            categoryName,
            pricingType,
            unitPrice,
            currency),
        agreedPrice,
        new Snapshot.Address(addressLine1, addressLine2, city, postalCode),
        customerNote,
        createdAt);
  }

  @PreUpdate
  void onUpdate() {
    updatedAt = Instant.now();
  }
}
