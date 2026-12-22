package com.snapserve.booking;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/** A customer asked a pro for a booking. See {@link BookingEvent} for when listeners run. */
public record BookingRequested(
    UUID bookingId, UUID customerId, UUID providerId, Instant scheduledStart)
    implements BookingEvent {

  @Override
  public Optional<BookingParty> actor() {
    return Optional.of(BookingParty.CUSTOMER);
  }
}
