package com.snapserve.notification;

import java.util.UUID;

/**
 * One piece of news for one person, which {@link Notifier} turns into an in-app notification and an
 * email. {@code title} and {@code body} may hold user-written text; {@code subject} may not.
 *
 * @param subject the email's subject line
 * @param bookingId the booking it is about, which the notification links to; null for news that
 *     isn't about a booking
 * @param path the page in the web app to send this recipient to, starting with a slash
 * @param action the label of the email's button to that page
 */
record Notice(
    UUID recipientId,
    NotificationType type,
    UUID bookingId,
    String title,
    String body,
    String subject,
    String path,
    String action) {

  /** News about a booking. */
  Notice(
      UUID recipientId,
      NotificationType type,
      UUID bookingId,
      String title,
      String body,
      String subject,
      String path) {
    this(recipientId, type, bookingId, title, body, subject, path, "View booking");
  }

  /** Never the text: it names people and quotes what they wrote. */
  @Override
  public String toString() {
    var about = bookingId == null ? "" : " for booking " + bookingId;
    return "Notice[" + type + about + " to account " + recipientId + "]";
  }
}
