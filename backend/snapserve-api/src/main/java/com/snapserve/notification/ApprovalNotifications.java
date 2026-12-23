package com.snapserve.notification;

import com.snapserve.provider.ProApproved;
import com.snapserve.provider.ProSentBack;
import java.util.List;
import java.util.UUID;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

/** Tells a pro what the admin decided, once it has committed. */
@Component
class ApprovalNotifications {

  private final Notifier notifier;

  ApprovalNotifications(Notifier notifier) {
    this.notifier = notifier;
  }

  @TransactionalEventListener
  void on(ProApproved event) {
    notifier.later(
        "approval of pro " + event.providerId(),
        () ->
            List.of(
                toPro(
                    event.providerId(),
                    NotificationType.PRO_APPROVED,
                    "Your profile is approved",
                    "Check that your services and working hours are up to date.",
                    "You’re approved · SnapServe",
                    "Open your dashboard")));
  }

  @TransactionalEventListener
  void on(ProSentBack event) {
    notifier.later(
        "sending back pro " + event.providerId(),
        () ->
            List.of(
                toPro(
                    event.providerId(),
                    NotificationType.PRO_SENT_BACK,
                    "Your profile needs changes",
                    "“"
                        + event.reason()
                        + "” Make the changes, then send your profile for review again.",
                    "Your profile needs changes · SnapServe",
                    "See what to change")));
  }

  /** News for the pro themselves, which leads to their dashboard. */
  private static Notice toPro(
      UUID providerId,
      NotificationType type,
      String title,
      String body,
      String subject,
      String action) {
    return new Notice(providerId, type, null, title, body, subject, "/pro/dashboard", action);
  }
}
