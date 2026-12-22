package com.snapserve.review;

import com.snapserve.booking.BookingReview;
import com.snapserve.booking.BookingReviews;
import java.time.OffsetDateTime;
import java.util.Collection;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Reviews as a booking shows them. Its own component, not part of {@link ReviewWritingService},
 * because the booking service depends on it and that service depends on the booking service.
 */
@Component
class BookingReviewReader implements BookingReviews {

  private final JdbcClient jdbc;

  BookingReviewReader(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  @Override
  @Transactional(readOnly = true)
  public Map<UUID, BookingReview> forBookings(Collection<UUID> bookingIds) {
    if (bookingIds.isEmpty()) {
      return Map.of();
    }
    return jdbc
        .sql(
            """
            SELECT r.booking_id, r.id, r.rating, r.comment, r.created_at, r.hidden_at,
                   rr.body AS reply_body, rr.created_at AS reply_created_at
            FROM reviews r
            LEFT JOIN review_replies rr ON rr.review_id = r.id
            WHERE r.booking_id IN (:bookingIds)
            """)
        .param("bookingIds", bookingIds)
        .query((rs, n) -> {
          var body = rs.getString("reply_body");
          return Map.entry(
              rs.getObject("booking_id", UUID.class),
              new BookingReview(
                  rs.getObject("id", UUID.class),
                  rs.getInt("rating"),
                  rs.getString("comment"),
                  rs.getObject("created_at", OffsetDateTime.class).toInstant(),
                  rs.getObject("hidden_at") != null,
                  body == null
                      ? null
                      : new BookingReview.Reply(
                          body,
                          rs.getObject("reply_created_at", OffsetDateTime.class).toInstant())));
        })
        .list()
        .stream()
        .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
  }
}
