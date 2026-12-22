package com.snapserve.booking;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/**
 * Something happened to a booking. {@link BookingService} publishes exactly one per transition,
 * inside the transition's transaction; listeners that act outside the database (notifications, #17)
 * should use {@code @TransactionalEventListener}, which runs them only once the change is committed
 * and never for one that rolled back.
 */
public sealed interface BookingEvent
    permits BookingRequested,
        BookingConfirmed,
        BookingDeclined,
        BookingCancelled,
        BookingExpired,
        BookingCompleted {

  UUID bookingId();

  UUID customerId();

  UUID providerId();

  Instant scheduledStart();

  /** Who did it, so the other party can be told; empty when the scheduler did. */
  Optional<BookingParty> actor();
}
