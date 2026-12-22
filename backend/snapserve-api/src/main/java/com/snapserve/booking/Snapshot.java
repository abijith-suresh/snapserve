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
 * @param outcome when the booking moved on from REQUESTED, and why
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
    Instant createdAt,
    Outcome outcome) {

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

  /**
   * What happened after the request: each transition's time, unset until it happens.
   *
   * @param declineNote the pro's optional note when declining
   * @param cancellationReason required when the pro cancels, optional for the customer
   */
  public record Outcome(
      Instant confirmedAt,
      Instant declinedAt,
      String declineNote,
      Instant cancelledAt,
      BookingParty cancelledBy,
      String cancellationReason,
      Instant expiredAt,
      Instant completedAt) {}
}
