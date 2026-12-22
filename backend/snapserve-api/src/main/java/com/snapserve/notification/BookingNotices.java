package com.snapserve.notification;

import com.snapserve.booking.BookingCancelled;
import com.snapserve.booking.BookingCompleted;
import com.snapserve.booking.BookingConfirmed;
import com.snapserve.booking.BookingDeclined;
import com.snapserve.booking.BookingEvent;
import com.snapserve.booking.BookingExpired;
import com.snapserve.booking.BookingParty;
import com.snapserve.booking.BookingRequested;
import com.snapserve.booking.BookingService.BookingView;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/**
 * Who hears about each booking event, and what they read. The person who acted is never told:
 *
 * <ul>
 *   <li>requested: the pro
 *   <li>accepted, declined, completed: the customer
 *   <li>cancelled: whoever didn't cancel
 *   <li>expired, which nobody did: both
 * </ul>
 */
final class BookingNotices {

  private static final DateTimeFormatter WHEN =
      DateTimeFormatter.ofPattern("EEEE d MMMM yyyy 'at' h:mm a z", Locale.ENGLISH);

  private final BookingEvent event;
  private final String pro;
  private final String customer;

  /** The service and time, such as "“Fix a tap” on Monday 4 May 2026 at 10:00 AM IST". */
  private final String job;

  private BookingNotices(BookingEvent event, BookingView view, ZoneId zone) {
    this.event = event;
    this.pro = view.provider().displayName();
    this.customer = view.customerName();
    this.job =
        "“"
            + view.booking().service().title()
            + "” on "
            + WHEN.withZone(zone).format(event.scheduledStart());
  }

  static List<Notice> about(BookingEvent event, BookingView view, ZoneId zone) {
    return new BookingNotices(event, view, zone).notices();
  }

  private List<Notice> notices() {
    return switch (event) {
      case BookingRequested e ->
          List.of(
              toPro(
                  NotificationType.BOOKING_REQUESTED,
                  "New booking request",
                  "New request from " + customer,
                  customer
                      + " asked for "
                      + job
                      + ". Accept or decline it before it starts, or it expires."));
      case BookingConfirmed e ->
          List.of(
              toCustomer(
                  NotificationType.BOOKING_CONFIRMED,
                  "Your booking is confirmed",
                  pro + " accepted your request",
                  "You’re booked for "
                      + job
                      + ". If your plans change, you can cancel any time before it starts."));
      case BookingDeclined e ->
          List.of(
              toCustomer(
                  NotificationType.BOOKING_DECLINED,
                  "Your booking request was declined",
                  pro + " can’t take this one",
                  "Your request for "
                      + job
                      + " was declined."
                      + quoted(" Their note: ", e.note())
                      + " You can choose another time or find another pro."));
      case BookingCancelled e ->
          List.of(
              e.cancelledBy() == BookingParty.CUSTOMER
                  ? toPro(
                      NotificationType.BOOKING_CANCELLED,
                      "A booking was cancelled",
                      customer + " cancelled",
                      customer
                          + " cancelled "
                          + job
                          + "."
                          + quoted(" Their reason: ", e.reason())
                          + " That time is free again.")
                  : toCustomer(
                      NotificationType.BOOKING_CANCELLED,
                      "Your booking was cancelled",
                      pro + " cancelled your booking",
                      pro
                          + " cancelled "
                          + job
                          + "."
                          + quoted(" Their reason: ", e.reason())
                          + " You can choose another time or find another pro."));
      case BookingExpired e ->
          List.of(
              toCustomer(
                  NotificationType.BOOKING_EXPIRED,
                  "Your booking request expired",
                  "Your request to " + pro + " expired",
                  "Nobody answered your request for "
                      + job
                      + " before its start time. You can choose another time or find another"
                      + " pro."),
              toPro(
                  NotificationType.BOOKING_EXPIRED,
                  "A booking request expired",
                  "A request from " + customer + " expired",
                  customer
                      + " asked for "
                      + job
                      + " and it started before you answered. Answer new requests early so you"
                      + " don’t miss the work."));
      case BookingCompleted e ->
          List.of(
              toCustomer(
                  NotificationType.BOOKING_COMPLETED,
                  "Your job is complete",
                  pro + " marked your job complete",
                  job
                      + " is done. Thanks for booking with SnapServe; the details stay on your"
                      + " booking."));
    };
  }

  private Notice toCustomer(NotificationType type, String subject, String title, String body) {
    return notice(event.customerId(), "/bookings/", type, subject, title, body);
  }

  private Notice toPro(NotificationType type, String subject, String title, String body) {
    return notice(event.providerId(), "/pro/bookings/", type, subject, title, body);
  }

  private Notice notice(
      UUID recipient,
      String area,
      NotificationType type,
      String subject,
      String title,
      String body) {
    return new Notice(
        recipient,
        type,
        event.bookingId(),
        title,
        body,
        subject + " · SnapServe",
        area + event.bookingId());
  }

  /** What someone wrote, in quotes after {@code lead}; nothing when they wrote nothing. */
  private static String quoted(String lead, String text) {
    return text == null || text.isBlank() ? "" : lead + "“" + text.strip() + "”";
  }
}
