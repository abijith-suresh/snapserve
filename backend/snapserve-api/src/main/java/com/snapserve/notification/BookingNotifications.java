package com.snapserve.notification;

import com.snapserve.booking.BookingEvent;
import com.snapserve.booking.BookingService;
import com.snapserve.shared.SchedulingProperties;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

/** Tells the right people about a booking change, once it has committed. */
@Component
class BookingNotifications {

  private final BookingService bookings;
  private final SchedulingProperties scheduling;
  private final Notifier notifier;

  BookingNotifications(
      BookingService bookings, SchedulingProperties scheduling, Notifier notifier) {
    this.bookings = bookings;
    this.scheduling = scheduling;
    this.notifier = notifier;
  }

  @TransactionalEventListener
  void on(BookingEvent event) {
    notifier.later(
        event.getClass().getSimpleName() + " of booking " + event.bookingId(),
        () ->
            BookingNotices.about(
                event, bookings.get(event.customerId(), event.bookingId()), scheduling.zone()));
  }
}
