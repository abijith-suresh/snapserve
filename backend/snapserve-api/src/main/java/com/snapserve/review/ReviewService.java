package com.snapserve.review;

import com.snapserve.account.AccountService;
import com.snapserve.shared.Paging;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Reviews customers left on completed bookings. Writing them arrives with the review flow; for now
 * this module reads what pros' public pages show. Hidden reviews are never returned.
 */
@Service
public class ReviewService {

  private final JdbcClient jdbc;
  private final AccountService accounts;

  ReviewService(JdbcClient jdbc, AccountService accounts) {
    this.jdbc = jdbc;
    this.accounts = accounts;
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
}
