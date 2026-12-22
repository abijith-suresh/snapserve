package com.snapserve.notification;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** A line in someone's notification list. Its text is fixed when it is written. */
@Entity
@Table(name = "notifications")
class Notification {

  static final int MAX_TITLE = 200;

  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private UUID id;

  @Column(name = "recipient_id", nullable = false, updatable = false)
  private UUID recipientId;

  @Enumerated(EnumType.STRING)
  @Column(nullable = false, length = 64, updatable = false)
  private NotificationType type;

  @Column(name = "booking_id", updatable = false)
  private UUID bookingId;

  @Column(nullable = false, length = MAX_TITLE, updatable = false)
  private String title;

  @Column(columnDefinition = "text", updatable = false)
  private String body;

  // Changed only by the repository's updates, so reading twice keeps the first time.
  @Column(name = "read_at", updatable = false)
  private Instant readAt;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  protected Notification() {}

  Notification(Notice notice, Instant now) {
    recipientId = notice.recipientId();
    type = notice.type();
    bookingId = notice.bookingId();
    title = fit(notice.title());
    body = notice.body();
    createdAt = now;
  }

  /** For one saved as already read. */
  void readFrom(Instant time) {
    readAt = time;
  }

  /** Cuts a title to the column, never between the two halves of a surrogate pair. */
  static String fit(String title) {
    if (title.length() <= MAX_TITLE) {
      return title;
    }
    var end = MAX_TITLE - 1;
    if (Character.isHighSurrogate(title.charAt(end - 1))) {
      end--;
    }
    return title.substring(0, end) + "…";
  }

  NotificationService.View view() {
    return new NotificationService.View(
        id, type, bookingId, title, body, readAt != null, createdAt);
  }
}
