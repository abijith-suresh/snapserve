package com.snapserve.review;

import com.snapserve.account.AccountService;
import com.snapserve.shared.Paging;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.RowCallbackHandler;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Reading reviews: what a pro's public page shows, where hidden reviews are never returned, and the
 * pro's own list of them. Writing is {@link ReviewWritingService}'s.
 */
@Service
public class ReviewService {

  /**
   * The visible reviews as {@code (provider_id, rating)} rows. Hidden reviews never count toward a
   * rating; read-model queries in other modules (pro search sorts on ratings) select from this
   * instead of the table, so the rule stays here.
   */
  public static final String VISIBLE_RATINGS_SQL =
      "SELECT provider_id, rating FROM reviews WHERE hidden_at IS NULL";

  private final JdbcClient jdbc;
  private final AccountService accounts;

  ReviewService(JdbcClient jdbc, AccountService accounts) {
    this.jdbc = jdbc;
    this.accounts = accounts;
  }

  /**
   * Every review a pro has received, hidden ones included: first those waiting for a reply (never
   * the hidden ones, which can't have one), then the rest, newest first in each.
   *
   * @param needsReplyOnly leave out the rest
   */
  @Transactional(readOnly = true)
  public Paging.Page<ReceivedReview> receivedBy(
      UUID providerId, boolean needsReplyOnly, Paging paging) {
    var needsReply =
        "(r.hidden_at IS NULL AND NOT EXISTS"
            + " (SELECT 1 FROM review_replies x WHERE x.review_id = r.id))";
    var where = "WHERE r.provider_id = :providerId" + (needsReplyOnly ? " AND " + needsReply : "");
    long total =
        jdbc.sql("SELECT count(*) FROM reviews r " + where)
            .param("providerId", providerId)
            .query(Long.class)
            .single();
    if (total == 0 || paging.offset() >= total) {
      return paging.page(List.of(), total);
    }
    var rows =
        jdbc.sql(
                "SELECT r.booking_id, r.customer_id FROM reviews r "
                    + where
                    + " ORDER BY "
                    + needsReply
                    + " DESC, r.created_at DESC, r.id DESC LIMIT :limit OFFSET :offset")
            .param("providerId", providerId)
            .param("limit", paging.size())
            .param("offset", paging.offset())
            .query((rs, n) ->
                new Received(
                    rs.getObject("booking_id", UUID.class),
                    rs.getObject("customer_id", UUID.class)))
            .list();
    var names = accounts.displayNames(rows.stream().map(Received::customerId).toList());
    return paging.page(
        rows.stream()
            .map(row ->
                new ReceivedReview(
                    row.bookingId(), names.getOrDefault(row.customerId(), "A customer")))
            .toList(),
        total);
  }

  private record Received(UUID bookingId, UUID customerId) {}

  /** One of a pro's reviews, named by its booking, with the customer as the pro knows them. */
  public record ReceivedReview(UUID bookingId, String customerName) {}

  /** A pro's average rating and how many visible reviews gave each star count. */
  @Transactional(readOnly = true)
  public RatingSummary ratingSummary(UUID providerId) {
    var counts = new long[5];
    jdbc.sql(
            "SELECT rating, count(*) AS n FROM ("
                + VISIBLE_RATINGS_SQL
                + ") visible WHERE provider_id = :providerId GROUP BY rating")
        .param("providerId", providerId)
        .query((RowCallbackHandler) rs -> counts[rs.getInt("rating") - 1] = rs.getLong("n"));
    long total = 0;
    long sum = 0;
    var distribution = new ArrayList<StarCount>();
    for (int stars = 5; stars >= 1; stars--) {
      var count = counts[stars - 1];
      total += count;
      sum += stars * count;
      distribution.add(new StarCount(stars, count));
    }
    var average =
        total == 0
            ? null
            : BigDecimal.valueOf(sum).divide(BigDecimal.valueOf(total), 2, RoundingMode.HALF_UP);
    return new RatingSummary(average, total, List.copyOf(distribution));
  }

  /** A pro's visible reviews, newest first, each with the pro's reply if there is one. */
  @Transactional(readOnly = true)
  public Paging.Page<PublicReview> forProvider(UUID providerId, Paging paging) {
    long total =
        jdbc.sql(
                "SELECT count(*) FROM reviews WHERE provider_id = :providerId"
                    + " AND hidden_at IS NULL")
            .param("providerId", providerId)
            .query(Long.class)
            .single();
    if (total == 0 || paging.offset() >= total) {
      return paging.page(List.of(), total);
    }
    var rows =
        jdbc.sql(
                """
                SELECT r.id, r.customer_id, r.rating, r.comment, r.created_at,
                       rr.body AS reply_body, rr.created_at AS reply_created_at
                FROM reviews r
                LEFT JOIN review_replies rr ON rr.review_id = r.id
                WHERE r.provider_id = :providerId AND r.hidden_at IS NULL
                ORDER BY r.created_at DESC, r.id DESC
                LIMIT :limit OFFSET :offset
                """)
            .param("providerId", providerId)
            .param("limit", paging.size())
            .param("offset", paging.offset())
            .query((rs, n) ->
                new Row(
                    rs.getObject("id", UUID.class),
                    rs.getObject("customer_id", UUID.class),
                    rs.getInt("rating"),
                    rs.getString("comment"),
                    rs.getObject("created_at", OffsetDateTime.class).toInstant(),
                    rs.getString("reply_body"),
                    instantOrNull(rs.getObject("reply_created_at", OffsetDateTime.class))))
            .list();
    var names = accounts.displayNames(rows.stream().map(Row::customerId).toList());
    return paging.page(
        rows.stream()
            .map(row ->
                new PublicReview(
                    row.id(),
                    shortName(names.getOrDefault(row.customerId(), "")),
                    row.rating(),
                    row.comment(),
                    row.createdAt(),
                    row.replyBody() == null
                        ? null
                        : new Reply(row.replyBody(), row.replyCreatedAt())))
            .toList(),
        total);
  }

  private static Instant instantOrNull(OffsetDateTime time) {
    return time == null ? null : time.toInstant();
  }

  /** "Asha Rao" becomes "Asha R.": enough to feel human, not enough to identify. */
  static String shortName(String displayName) {
    var parts = displayName.strip().split("\\s+");
    if (parts.length == 0 || parts[0].isEmpty()) {
      return "A customer";
    }
    if (parts.length == 1) {
      return parts[0];
    }
    return parts[0]
        + " "
        + parts[parts.length - 1]
            .codePoints()
            .limit(1)
            .collect(StringBuilder::new, StringBuilder::appendCodePoint, StringBuilder::append)
        + ".";
  }

  private record Row(
      UUID id,
      UUID customerId,
      int rating,
      String comment,
      Instant createdAt,
      String replyBody,
      Instant replyCreatedAt) {}

  /** A review as anyone may read it; the author is shortened to first name and initial. */
  public record PublicReview(
      UUID id, String authorName, int rating, String comment, Instant createdAt, Reply reply) {}

  public record Reply(String body, Instant createdAt) {}

  /** Average of visible reviews (null with none), their count, and the spread from 5 to 1. */
  public record RatingSummary(BigDecimal average, long count, List<StarCount> distribution) {}

  public record StarCount(int stars, long count) {}
}
