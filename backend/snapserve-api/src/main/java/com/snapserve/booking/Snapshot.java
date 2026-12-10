package com.snapserve.booking;

import com.snapserve.provider.PricingType;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

/**
 * A booking as plain values: what the web layer shows and other modules may know.
 *
 * @param service the service as it was when the booking was made
 * @param agreedPrice the fixed price, or the hourly rate times the hours booked (an estimate)
 * @param address the service address as it was when the booking was made
 */
public record Snapshot(
    UUID id,
    UUID customerId,
    UUID providerId,
    BookingStatus status,
    Instant scheduledStart,
    Instant scheduledEnd,
    int durationMinutes,
    Service service,
    BigDecimal agreedPrice,
    Address address,
    String customerNote,
    Instant createdAt) {

  /**
   * The booked service, copied at booking time.
   *
   * @param offeringId links back to the live service, which may have changed since
   * @param unitPrice the fixed price for FIXED, the hourly rate for HOURLY
   */
  public record Service(
      UUID offeringId,
      String title,
      String categorySlug,
      String categoryName,
      PricingType pricingType,
      BigDecimal unitPrice,
      String currency) {}

  /** Where the job is, copied at booking time. */
  public record Address(String line1, String line2, String city, String postalCode) {}
}
