package com.snapserve.booking;

import java.util.Collection;
import java.util.Map;
import java.util.UUID;

/**
 * What the booking module needs to know about reviews, to show them on a booking. The review module
 * implements it, so booking never depends on it.
 */
public interface BookingReviews {

  /** The reviews of these bookings by booking id, in one query; unreviewed ones are left out. */
  Map<UUID, BookingReview> forBookings(Collection<UUID> bookingIds);
}
