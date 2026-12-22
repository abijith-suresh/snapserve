package com.snapserve.booking;

import java.time.Instant;
import java.util.Arrays;
import java.util.List;
import java.util.Optional;
import org.springframework.http.HttpStatus;

/**
 * The booking state machine, as pure rules: who may do what, from which status, and when.
 *
 * <pre>
 * REQUESTED → CONFIRMED → COMPLETED
 *     │           │
 *     ├→ DECLINED └→ CANCELLED
 *     ├→ CANCELLED
 *     └→ EXPIRED
 * </pre>
 *
 * <ul>
 *   <li>Only the booked pro accepts or declines, and only before the start: a request still
 *       unanswered at its start expires instead.
 *   <li>The customer cancels a request or a confirmed booking before it starts.
 *   <li>The pro cancels a confirmed booking, with a reason; a request is declined, not cancelled.
 *   <li>Only the pro completes, and only once the scheduled end has passed.
 * </ul>
 *
 * A refusal is 404 when the action isn't the caller's to take, answered exactly like a booking that
 * doesn't exist, and 409 when it is theirs but the booking's status or time rules it out.
 */
final class BookingLifecycle {

  static final String DECLINE_INSTEAD = "Decline a request instead of cancelling it";
  static final String TOO_LATE_TO_ANSWER =
      "This request’s start time has passed, so it can’t be answered any more.";
  static final String TOO_LATE_TO_CANCEL =
      "This booking has already started, so it can’t be cancelled any more.";
  static final String TOO_EARLY_TO_COMPLETE =
      "You can mark this job completed once its scheduled end has passed.";

  private BookingLifecycle() {}

  /** Why the action is refused, or empty when it's allowed. */
  static Optional<Refusal> refusal(
      BookingStatus status,
      Instant start,
      Instant end,
      BookingParty actor,
      BookingAction action,
      Instant now) {
    return Optional.ofNullable(
        switch (action) {
          case ACCEPT, DECLINE -> {
            if (actor != BookingParty.PROVIDER) {
              yield notTheirs();
            }
            if (status != BookingStatus.REQUESTED) {
              yield wrongStatus(status, action);
            }
            yield now.isBefore(start) ? null : conflict(TOO_LATE_TO_ANSWER);
          }
          case CANCEL -> {
            if (actor == BookingParty.PROVIDER) {
              if (status == BookingStatus.REQUESTED) {
                yield conflict(DECLINE_INSTEAD);
              }
              yield status == BookingStatus.CONFIRMED ? null : wrongStatus(status, action);
            }
            if (!status.holdsTime()) {
              yield wrongStatus(status, action);
            }
            yield now.isBefore(start) ? null : conflict(TOO_LATE_TO_CANCEL);
          }
          case COMPLETE -> {
            if (actor != BookingParty.PROVIDER) {
              yield notTheirs();
            }
            if (status != BookingStatus.CONFIRMED) {
              yield wrongStatus(status, action);
            }
            yield now.isBefore(end) ? conflict(TOO_EARLY_TO_COMPLETE) : null;
          }
        });
  }

  /** What the party may do to the booking right now, for the UI to offer. */
  static List<BookingAction> allowed(
      BookingStatus status, Instant start, Instant end, BookingParty actor, Instant now) {
    return Arrays.stream(BookingAction.values())
        .filter(action -> refusal(status, start, end, actor, action, now).isEmpty())
        .toList();
  }

  /** Whether the expiry job should close this booking: a request still unanswered at its start. */
  static boolean expires(BookingStatus status, Instant start, Instant now) {
    return status == BookingStatus.REQUESTED && !now.isBefore(start);
  }

  /** "This booking is already cancelled, so it can’t be accepted." */
  static String wrongStatusMessage(BookingStatus status, BookingAction action) {
    var is =
        switch (status) {
          case REQUESTED -> "is still a request";
          case CONFIRMED -> "is already confirmed";
          case DECLINED -> "was declined";
          case CANCELLED -> "was cancelled";
          case EXPIRED -> "has expired";
          case COMPLETED -> "is already completed";
        };
    var verb =
        switch (action) {
          case ACCEPT -> "accepted";
          case DECLINE -> "declined";
          case CANCEL -> "cancelled";
          case COMPLETE -> "marked completed";
        };
    return "This booking " + is + ", so it can’t be " + verb + ".";
  }

  private static Refusal wrongStatus(BookingStatus status, BookingAction action) {
    return conflict(wrongStatusMessage(status, action));
  }

  private static Refusal notTheirs() {
    return new Refusal(HttpStatus.NOT_FOUND, BookingService.NOT_FOUND);
  }

  private static Refusal conflict(String message) {
    return new Refusal(HttpStatus.CONFLICT, message);
  }

  /** A refused action: 404 or 409, with a message the client can show. */
  record Refusal(HttpStatus status, String message) {}
}
