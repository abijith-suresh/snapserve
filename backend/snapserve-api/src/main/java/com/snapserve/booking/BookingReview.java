package com.snapserve.booking;

import java.time.Instant;
import java.util.UUID;

/**
 * The review of a booking as its customer and pro see it, hidden or not.
 *
 * @param hidden an admin took it off the pro's public page and out of their rating
 * @param reply the pro's public answer, or null
 */
public record BookingReview(
    UUID id, int rating, String comment, Instant createdAt, boolean hidden, Reply reply) {

  public record Reply(String body, Instant createdAt) {}
}
