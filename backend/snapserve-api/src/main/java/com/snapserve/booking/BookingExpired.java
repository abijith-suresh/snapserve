package com.snapserve.booking;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/** A request reached its start time unanswered. See {@link BookingEvent} for when listeners run. */
public record BookingExpired(
    UUID bookingId, UUID customerId, UUID providerId, Instant scheduledStart)
    implements BookingEvent {

  @Override
  public Optional<BookingParty> actor() {
    return Optional.empty();
  }
}
