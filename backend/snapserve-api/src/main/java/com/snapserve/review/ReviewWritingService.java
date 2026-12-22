package com.snapserve.review;

import com.snapserve.booking.BookingReview;
import com.snapserve.booking.BookingReviews;
import com.snapserve.booking.BookingService;
import com.snapserve.booking.BookingService.BookingView;
import com.snapserve.booking.BookingStatus;
import com.snapserve.shared.exception.ApiException;
import java.time.Clock;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * Writing reviews: the booking's customer reviews a completed job once, and its pro replies once.
 * Neither can be edited or deleted. A hidden review can't be replied to: the reply is public and
 * nobody would see it.
 *
 * <p>Who is on a booking, and whether it is completed, is asked of the booking service; a completed
 * booking never changes state again, so the answer holds for the rest of the transaction. "Only
 * once" is the database's to decide: of two posts at once, the second waits for the first and then
 * inserts nothing.
 */
@Service
public class ReviewWritingService {

  static final String NOT_COMPLETED = "You can review a job once it’s completed.";
  static final String ALREADY_REVIEWED = "You’ve already reviewed this job.";
  static final String NO_REVIEW = "There’s no review to reply to yet.";
  static final String HIDDEN = "This review is hidden, so it can’t be replied to.";
  static final String ALREADY_REPLIED = "You’ve already replied to this review.";

  private final BookingService bookings;
  private final BookingReviews reviews;
  private final ApplicationEventPublisher events;
  private final JdbcClient jdbc;
  private final Clock clock;

  ReviewWritingService(
      BookingService bookings,
      BookingReviews reviews,
      ApplicationEventPublisher events,
      JdbcClient jdbc,
      Clock clock) {
    this.bookings = bookings;
    this.reviews = reviews;
    this.events = events;
    this.jdbc = jdbc;
    this.clock = clock;
  }

  /**
   * The customer reviews their job. Publishes {@link ReviewPosted}.
   *
   * @param rating 1 to 5
   * @param comment optional; blank means none
   * @throws ApiException 404 when there is no such booking or the account isn't its customer; 409
   *     when it isn't completed or is already reviewed
   */
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public BookingReview post(UUID accountId, UUID bookingId, int rating, String comment) {
    var booking = bookings.get(accountId, bookingId).booking();
    if (!booking.customerId().equals(accountId)) {
      throw notFound();
    }
    if (booking.status() != BookingStatus.COMPLETED) {
      throw conflict(NOT_COMPLETED);
    }
    var reviewId = UUID.randomUUID();
    int inserted =
        jdbc.sql(
                """
                INSERT INTO reviews
                    (id, booking_id, customer_id, provider_id, rating, comment, created_at,
                     updated_at)
                VALUES (:id, :bookingId, :customerId, :providerId, :rating, :comment, :now, :now)
                ON CONFLICT (booking_id) DO NOTHING
                """)
            .param("id", reviewId)
            .param("bookingId", bookingId)
            .param("customerId", booking.customerId())
            .param("providerId", booking.providerId())
            .param("rating", rating)
            .param("comment", comment == null || comment.isBlank() ? null : comment.strip())
            .param("now", clock.instant().atOffset(ZoneOffset.UTC))
            .update();
    if (inserted == 0) {
      throw conflict(ALREADY_REVIEWED);
    }
    events.publishEvent(
        new ReviewPosted(reviewId, bookingId, booking.customerId(), booking.providerId(), rating));
    return stored(bookingId);
  }

  /**
   * The pro answers the review of their job, publicly.
   *
   * @throws ApiException 400 with a field error on {@code body} when it is blank; 404 when there is
   *     no such booking or the account isn't its pro; 409 when there is no review, it is hidden, or
   *     it already has a reply
   */
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public BookingReview reply(UUID accountId, UUID bookingId, String body) {
    // The same idea of blank as a comment's. @NotBlank only knows ASCII space, so a reply of,
    // say, em spaces gets this far and would be stored empty.
    if (body.isBlank()) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "Request validation failed", Map.of("body", "Write a reply"));
    }
    BookingView view = bookings.get(accountId, bookingId);
    if (!view.booking().providerId().equals(accountId)) {
      throw notFound();
    }
    var review = view.review();
    if (review == null) {
      throw conflict(NO_REVIEW);
    }
    if (review.hidden()) {
      throw conflict(HIDDEN);
    }
    int inserted =
        jdbc.sql(
                """
                INSERT INTO review_replies (review_id, provider_id, body, created_at, updated_at)
                VALUES (:reviewId, :providerId, :body, :now, :now)
                ON CONFLICT (review_id) DO NOTHING
                """)
            .param("reviewId", review.id())
            .param("providerId", accountId)
            .param("body", body.strip())
            .param("now", clock.instant().atOffset(ZoneOffset.UTC))
            .update();
    if (inserted == 0) {
      throw conflict(ALREADY_REPLIED);
    }
    return stored(bookingId);
  }

  private BookingReview stored(UUID bookingId) {
    return reviews.forBookings(List.of(bookingId)).get(bookingId);
  }

  private static ApiException notFound() {
    return new ApiException(HttpStatus.NOT_FOUND, "There is no such booking");
  }

  private static ApiException conflict(String message) {
    return new ApiException(HttpStatus.CONFLICT, message);
  }
}
