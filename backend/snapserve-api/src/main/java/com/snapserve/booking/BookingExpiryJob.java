package com.snapserve.booking;

import java.util.UUID;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Expires requests nobody answered before their start. Runs every {@link #INTERVAL_SECONDS} seconds
 * by default, so a request expires within a minute of its start time.
 */
@Component
class BookingExpiryJob {

  /** Default seconds between runs; {@code app.bookings.expiry-check-seconds} overrides it. */
  static final long INTERVAL_SECONDS = 30;

  private static final Logger log = LoggerFactory.getLogger(BookingExpiryJob.class);

  private final BookingService bookings;

  BookingExpiryJob(BookingService bookings) {
    this.bookings = bookings;
  }

  @Scheduled(
      initialDelayString = "${app.bookings.expiry-check-seconds:" + INTERVAL_SECONDS + "}",
      fixedDelayString = "${app.bookings.expiry-check-seconds:" + INTERVAL_SECONDS + "}",
      timeUnit = TimeUnit.SECONDS)
  void expireDue() {
    int expired = 0;
    for (UUID id : bookings.dueToExpire()) {
      try {
        if (bookings.expire(id)) {
          expired++;
        }
      } catch (RuntimeException e) {
        // One booking that can't be closed mustn't hold up the rest; the next run retries it.
        log.error("Could not expire booking {}", id, e);
      }
    }
    if (expired > 0) {
      log.info("Expired {} unanswered booking requests", expired);
    }
  }
}
