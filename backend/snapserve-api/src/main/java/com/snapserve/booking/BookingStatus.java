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

  /** Whether the booking still holds the pro's time. */
  public boolean holdsTime() {
    return this == REQUESTED || this == CONFIRMED;
  }
}
