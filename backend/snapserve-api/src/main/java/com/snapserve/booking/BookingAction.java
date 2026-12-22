package com.snapserve.booking;

/** What a party can do to a booking. Expiry is the scheduler's alone, so it isn't listed. */
public enum BookingAction {
  /** The pro takes a request: REQUESTED to CONFIRMED. */
  ACCEPT,
  /** The pro turns a request down, with an optional note: REQUESTED to DECLINED. */
  DECLINE,
  /**
   * The customer withdraws a request or a confirmed booking before it starts, or the pro calls off
   * a confirmed one with a reason: to CANCELLED.
   */
  CANCEL,
  /** The pro marks a confirmed job done once its scheduled end has passed: to COMPLETED. */
  COMPLETE
}
