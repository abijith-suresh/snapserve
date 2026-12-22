package com.snapserve.notification;

import com.snapserve.booking.BookingEvent;
import com.snapserve.booking.BookingService.BookingView;
import com.snapserve.review.ReviewPosted;
import com.snapserve.shared.Paging;
import com.snapserve.shared.SchedulingProperties;
import com.snapserve.shared.exception.ApiException;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Each account's own notifications. Every method takes the recipient, so nobody can read or change
 * another's: theirs simply don't exist for anyone else.
 */
@Service
public class NotificationService {

  static final String NOT_FOUND = "There is no such notification";

  private final NotificationRepository notifications;
  private final Clock clock;
  private final SchedulingProperties scheduling;

  NotificationService(
      NotificationRepository notifications, Clock clock, SchedulingProperties scheduling) {
    this.notifications = notifications;
    this.clock = clock;
    this.scheduling = scheduling;
  }

  /**
   * Writes the notification one person would have had for something that happened to a booking in
   * the past, for seeded history. No email is sent. Live changes don't come through here: they
   * reach {@link Notifier} from their events.
   *
   * @param recipientId someone the event is news to; nothing is written for anyone else
   * @param happened when it happened, which dates the notification
   */
  @Transactional
  public void recordPast(
      BookingEvent event, BookingView booking, UUID recipientId, Instant happened, boolean read) {
    record(BookingNotices.about(event, booking, scheduling.zone()), recipientId, happened, read);
  }

  /** The same for a past review, which is news to the pro only. */
  @Transactional
  public void recordPast(
      ReviewPosted event, BookingView booking, UUID recipientId, Instant happened, boolean read) {
    record(
        ReviewNotifications.about(event, booking, scheduling.zone()), recipientId, happened, read);
  }

  private void record(List<Notice> notices, UUID recipientId, Instant happened, boolean read) {
    notices.stream()
        .filter(notice -> notice.recipientId().equals(recipientId))
        .forEach(notice -> {
          var notification = new Notification(notice, happened);
          if (read) {
            notification.readFrom(happened);
          }
          notifications.save(notification);
        });
  }

  /** The account's notifications, newest first. */
  @Transactional(readOnly = true)
  public Paging.Page<View> list(UUID recipientId, Paging paging) {
    var newest = Sort.by(Sort.Order.desc("createdAt"), Sort.Order.desc("id"));
    var page =
        notifications.findByRecipientId(
            recipientId, PageRequest.of(paging.page(), paging.size(), newest));
    return paging.page(
        page.getContent().stream().map(Notification::view).toList(), page.getTotalElements());
  }

  @Transactional(readOnly = true)
  public long unreadCount(UUID recipientId) {
    return notifications.countByRecipientIdAndReadAtIsNull(recipientId);
  }

  /**
   * Marks one notification read; doing it again changes nothing.
   *
   * @throws ApiException 404 when the account has no such notification
   */
  @Transactional
  public void markRead(UUID recipientId, UUID id) {
    if (notifications.markRead(id, recipientId, clock.instant()) == 0
        && !notifications.existsByIdAndRecipientId(id, recipientId)) {
      throw new ApiException(HttpStatus.NOT_FOUND, NOT_FOUND);
    }
  }

  @Transactional
  public void markAllRead(UUID recipientId) {
    notifications.markAllRead(recipientId, clock.instant());
  }

  /** A notification as its recipient sees it. */
  public record View(
      UUID id,
      NotificationType type,
      UUID bookingId,
      String title,
      String body,
      boolean read,
      Instant createdAt) {}
}
