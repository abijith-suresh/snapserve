package com.snapserve.booking;

import java.time.Instant;
import java.util.UUID;

/**
 * A customer asked a pro for a booking. Published inside the booking's transaction; listeners that
 * act on it outside the database (notifications, #17) should use {@code TransactionalEventListener}
 * so they only run once the booking is committed.
 */
public record BookingRequested(
    UUID bookingId, UUID customerId, UUID providerId, Instant scheduledStart) {}
