package com.snapserve.booking;

/** How booking lists are split for customers and pros alike. */
public enum BookingGroup {
  /** Waiting for the pro's answer, soonest first. */
  REQUESTED,
  /** Confirmed and not yet ended, soonest first. */
  UPCOMING,
  /**
   * Confirmed jobs whose end has passed and that the pro hasn't marked completed, earliest first.
   * These are also part of {@link #PAST}.
   */
  TO_COMPLETE,
  /**
   * Over: declined, cancelled, expired, completed, and confirmed jobs whose end has passed but that
   * the pro hasn't marked completed yet; latest first.
   */
  PAST
}
