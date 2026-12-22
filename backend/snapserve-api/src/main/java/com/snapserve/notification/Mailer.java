package com.snapserve.notification;

import com.snapserve.shared.BackgroundExecutor;
import jakarta.annotation.PreDestroy;
import jakarta.mail.MessagingException;
import java.nio.charset.StandardCharsets;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * The one way other modules send email. Delivery is best effort: it happens after the caller's
 * transaction commits (never for one that rolls back), on a small pool of its own, and a failure is
 * logged and goes no further. There are no retries.
 */
@Component
public class Mailer {

  private static final Logger log = LoggerFactory.getLogger(Mailer.class);

  private final JavaMailSender sender;
  private final MailProperties properties;
  private final BackgroundExecutor executor = new BackgroundExecutor("mail", 2, 200);

  Mailer(JavaMailSender sender, MailProperties properties) {
    this.sender = sender;
    this.properties = properties;
  }

  /** Queues the email; inside a transaction, only once it has committed. Never throws. */
  public void send(Email email) {
    if (!TransactionSynchronizationManager.isSynchronizationActive()) {
      executor.execute(() -> deliver(email));
      return;
    }
    TransactionSynchronizationManager.registerSynchronization(
        new TransactionSynchronization() {
          @Override
          public void afterCommit() {
            executor.execute(() -> deliver(email));
          }
        });
  }

  private void deliver(Email email) {
    try {
      var message = sender.createMimeMessage();
      var helper = new MimeMessageHelper(message, true, StandardCharsets.UTF_8.name());
      helper.setFrom(properties.from());
      helper.setTo(email.to());
      helper.setSubject(email.subject());
      helper.setText(EmailLayout.text(email), EmailLayout.html(email));
      sender.send(message);
    } catch (MessagingException | RuntimeException e) {
      // Only exception types: mail errors quote addresses, and the body may hold a secret link.
      log.warn("Could not send the {} email to {}: {}", email.kind(), mask(email.to()), causes(e));
    }
  }

  /** Enough to recognise a recipient in support, without writing the address to the log. */
  private static String mask(String address) {
    var at = address.lastIndexOf('@');
    return at < 1 ? "***" : address.charAt(0) + "***" + address.substring(at);
  }

  private static String causes(Throwable failure) {
    var names = new StringBuilder(failure.getClass().getSimpleName());
    var cause = failure.getCause();
    for (int depth = 0; cause != null && depth < 4; depth++, cause = cause.getCause()) {
      names.append(" <- ").append(cause.getClass().getSimpleName());
    }
    return names.toString();
  }

  @PreDestroy
  void shutdown() {
    executor.close();
  }
}
