package com.snapserve.notification;

import java.util.UUID;

/**
 * One piece of news for one person, which {@link Notifier} turns into an in-app notification and an
 * email. {@code title} and {@code body} may hold user-written text; {@code subject} may not.
 *
 * @param subject the email's subject line
 * @param bookingId the booking it is about, which the notification and the email link to
 * @param path the booking's page in the web app for this recipient, starting with a slash
 */
record Notice(
    UUID recipientId,
    NotificationType type,
    UUID bookingId,
    String title,
    String body,
    String subject,
    String path) {

  /** Never the text: it names people and quotes what they wrote. */
  @Override
  public String toString() {
    return "Notice[" + type + " for booking " + bookingId + " to account " + recipientId + "]";
  }
}
