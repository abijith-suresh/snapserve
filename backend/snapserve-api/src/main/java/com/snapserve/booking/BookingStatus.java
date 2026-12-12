package com.snapserve.booking;

/**
 * Where a booking is in its life. A new booking is REQUESTED; the other transitions arrive with
 * booking management (#38).
 */
public enum BookingStatus {
  REQUESTED,
  CONFIRMED,
  DECLINED,
  CANCELLED,
  EXPIRED,
  COMPLETED;

  /**
   * {@link #holdsTime()} as a SQL list, for queries over the bookings table. The partial unique
   * index {@code bookings_provider_active_start_key} (migration V2) lists the same statuses; change
   * all three together. {@code BookingStatusTest} keeps this constant and the method in step.
   */
  static final String HOLDS_TIME_SQL = "('REQUESTED', 'CONFIRMED')";

  /** Whether the booking still holds the pro's time. See {@link #HOLDS_TIME_SQL}. */
  public boolean holdsTime() {
    return this == REQUESTED || this == CONFIRMED;
  }
}
