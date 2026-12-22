package com.snapserve.booking;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/**
 * The pro turned a request down. See {@link BookingEvent} for when listeners run.
 *
 * @param note the pro's note to the customer, or null
 */
public record BookingDeclined(
    UUID bookingId, UUID customerId, UUID providerId, Instant scheduledStart, String note)
    implements BookingEvent {

  @Override
  public Optional<BookingParty> actor() {
    return Optional.of(BookingParty.PROVIDER);
  }
}
