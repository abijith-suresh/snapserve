package com.snapserve.booking;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/** The pro marked a job done; the customer may now review it. See {@link BookingEvent}. */
public record BookingCompleted(
    UUID bookingId, UUID customerId, UUID providerId, Instant scheduledStart)
    implements BookingEvent {

  @Override
  public Optional<BookingParty> actor() {
    return Optional.of(BookingParty.PROVIDER);
  }
}
