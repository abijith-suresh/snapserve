package com.snapserve.booking;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/**
 * A request or a confirmed booking was called off. See {@link BookingEvent} for when listeners run.
 *
 * @param cancelledBy who called it off; the other party is the one to tell
 * @param reason always set when the pro cancels; optional for the customer
 */
public record BookingCancelled(
    UUID bookingId,
    UUID customerId,
    UUID providerId,
    Instant scheduledStart,
    BookingParty cancelledBy,
    String reason)
    implements BookingEvent {

  @Override
  public Optional<BookingParty> actor() {
    return Optional.of(cancelledBy);
  }
}
