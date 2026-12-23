package com.snapserve.notification;

import com.snapserve.account.AccountService;
import com.snapserve.shared.BackgroundExecutor;
import com.snapserve.shared.PublicUrlProperties;
import jakarta.annotation.PreDestroy;
import java.time.Clock;
import java.util.List;
import java.util.Locale;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Delivers {@link Notice}s: for each, an in-app notification in its own transaction and one email.
 * Both are best effort and independent, so a failure is logged and stops nothing else.
 *
 * <p>The work runs on a thread of its own. A caller has just committed and still holds its database
 * connection, so writing there would need a second one and make the request wait for it.
 */
@Component
class Notifier {

  private static final Logger log = LoggerFactory.getLogger(Notifier.class);

  private final NotificationRepository notifications;
  private final AccountService accounts;
  private final Mailer mailer;
  private final PublicUrlProperties publicUrl;
  private final Clock clock;
  private final TransactionTemplate transactions;
  // One thread, so news arrives in the order it happened; the queue holds a large expiry run.
  private final BackgroundExecutor executor = new BackgroundExecutor("notifications", 1, 1000);

  Notifier(
      NotificationRepository notifications,
      AccountService accounts,
      Mailer mailer,
      PublicUrlProperties publicUrl,
      Clock clock,
      PlatformTransactionManager transactionManager) {
    this.notifications = notifications;
    this.accounts = accounts;
    this.mailer = mailer;
    this.publicUrl = publicUrl;
    this.clock = clock;
    this.transactions = new TransactionTemplate(transactionManager);
  }

  /**
   * Composes and delivers soon, off the caller's thread. Never throws.
   *
   * @param about a short name for logs, such as the event's class
   */
  void later(String about, Supplier<List<Notice>> notices) {
    executor.execute(() -> {
      List<Notice> composed;
      try {
        composed = notices.get();
      } catch (RuntimeException e) {
        log.error("Could not compose notifications for {}", about, e);
        return;
      }
      composed.forEach(this::deliver);
    });
  }

  private void deliver(Notice notice) {
    try {
      transactions.executeWithoutResult(
          status -> notifications.save(new Notification(notice, clock.instant())));
    } catch (RuntimeException e) {
      log.error("Could not save {}", notice, e);
    }
    try {
      email(notice);
    } catch (RuntimeException e) {
      // The type only: a database error can quote the address.
      log.warn("Could not prepare the email for {}: {}", notice, e.getClass().getSimpleName());
    }
  }

  private void email(Notice notice) {
    var recipient = accounts.find(notice.recipientId()).orElseThrow().account();
    mailer.send(
        new Email(
            notice.type().name().toLowerCase(Locale.ROOT).replace('_', '-'),
            recipient.email(),
            notice.subject(),
            notice.title(),
            List.of("Hi " + recipient.displayName() + ",", notice.body()),
            new Email.Action(notice.action(), publicUrl.link(notice.path())),
            null));
  }

  @PreDestroy
  void shutdown() {
    executor.close();
  }
}
