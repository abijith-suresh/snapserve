package com.snapserve.booking;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/** The pro accepted a request. See {@link BookingEvent} for when listeners run. */
public record BookingConfirmed(
    UUID bookingId, UUID customerId, UUID providerId, Instant scheduledStart)
    implements BookingEvent {

  @Override
  public Optional<BookingParty> actor() {
    return Optional.of(BookingParty.PROVIDER);
  }
}
