package com.snapserve.booking;

/** How booking lists are split for customers and pros alike. */
public enum BookingGroup {
  /**
   * Everything not over yet: requests and confirmed jobs, including ones whose end has passed and
   * that the pro hasn't marked completed; soonest first. No booking is also in {@link #PAST}.
   */
  OPEN,
  /** Waiting for the pro's answer, soonest first. */
  REQUESTED,
  /** Confirmed and not yet ended, soonest first. */
  UPCOMING,
  /**
   * Confirmed jobs whose end has passed and that the pro hasn't marked completed, earliest first.
   * These are part of {@link #OPEN}.
   */
  TO_COMPLETE,
  /** Over: declined, cancelled, expired and completed; latest first. */
  PAST
}
