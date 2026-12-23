package com.snapserve.notification;

/**
 * What a notification is about. The name is stored in {@code notifications.type} and returned by
 * the API, so existing values never change; a new kind of news adds a value here and a listener
 * that hands {@link Notifier} its {@link Notice}s.
 */
public enum NotificationType {
  BOOKING_REQUESTED,
  BOOKING_CONFIRMED,
  BOOKING_DECLINED,
  BOOKING_CANCELLED,
  BOOKING_EXPIRED,
  BOOKING_COMPLETED,
  REVIEW_POSTED,
  PRO_APPROVED,
  PRO_SENT_BACK
}
