package com.snapserve.notification;

import com.snapserve.shared.Paging;
import com.snapserve.shared.exception.ApiException;
import java.time.Clock;
import java.time.Instant;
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

  NotificationService(NotificationRepository notifications, Clock clock) {
    this.notifications = notifications;
    this.clock = clock;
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
