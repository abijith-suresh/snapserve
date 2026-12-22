package com.snapserve.notification;

import java.util.List;
import java.util.Objects;

/**
 * One email, as content rather than markup: {@link Mailer} lays it out as HTML and plain text and
 * escapes every string, so callers may pass user-written text as it is.
 *
 * @param kind a short fixed name for logs, such as {@code password-reset}; never personal data
 * @param to the recipient's address
 * @param subject the subject line; keep user-written text out of it
 * @param heading the first line of the message
 * @param paragraphs the message, one string per paragraph
 * @param action the one thing to do, or null
 * @param footnote small print under the action, or null
 */
public record Email(
    String kind,
    String to,
    String subject,
    String heading,
    List<String> paragraphs,
    Action action,
    String footnote) {

  public Email {
    Objects.requireNonNull(kind);
    Objects.requireNonNull(to);
    Objects.requireNonNull(subject);
    Objects.requireNonNull(heading);
    paragraphs = List.copyOf(paragraphs);
  }

  /** A button linking into the web app. The URL must be one SnapServe built. */
  public record Action(String label, String url) {}

  /** Never prints the recipient or the link, which may carry a secret. */
  @Override
  public String toString() {
    return "Email[" + kind + "]";
  }
}
