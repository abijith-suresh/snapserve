package com.snapserve.notification;

import com.snapserve.booking.BookingService;
import com.snapserve.booking.BookingService.BookingView;
import com.snapserve.review.ReviewPosted;
import com.snapserve.shared.SchedulingProperties;
import java.time.ZoneId;
import java.util.List;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionalEventListener;

/** Tells the pro about a new review, once it has committed. */
@Component
class ReviewNotifications {

  private final BookingService bookings;
  private final SchedulingProperties scheduling;
  private final Notifier notifier;

  ReviewNotifications(BookingService bookings, SchedulingProperties scheduling, Notifier notifier) {
    this.bookings = bookings;
    this.scheduling = scheduling;
    this.notifier = notifier;
  }

  @TransactionalEventListener
  void on(ReviewPosted event) {
    notifier.later(
        "review of booking " + event.bookingId(),
        () -> about(event, bookings.get(event.providerId(), event.bookingId()), scheduling.zone()));
  }

  /** Nothing for a review that has been hidden by the time this runs. */
  static List<Notice> about(ReviewPosted event, BookingView view, ZoneId zone) {
    var review = view.review();
    if (review == null || review.hidden()) {
      return List.of();
    }
    var customer = view.customerName();
    var job =
        "“"
            + view.booking().service().title()
            + "” on "
            + BookingNotices.WHEN.withZone(zone).format(view.booking().scheduledStart());
    return List.of(
        new Notice(
            event.providerId(),
            NotificationType.REVIEW_POSTED,
            event.bookingId(),
            "New review from " + customer,
            customer
                + " gave "
                + job
                + " "
                + review.rating()
                + " out of 5."
                + BookingNotices.quoted(" They wrote: ", review.comment())
                + " You can reply once, publicly.",
            "You have a new review · SnapServe",
            "/pro/bookings/" + event.bookingId()));
  }
}
