package com.snapserve.review;

import java.util.UUID;

/**
 * A customer reviewed a completed job. Published inside the transaction that stores the review, so
 * listeners that act outside the database (notifications) should use
 * {@code @TransactionalEventListener}, like {@code BookingEvent}'s.
 */
public record ReviewPosted(
    UUID reviewId, UUID bookingId, UUID customerId, UUID providerId, int rating) {}
