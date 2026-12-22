package com.snapserve.review;

import com.snapserve.account.AccountService;
import com.snapserve.shared.Paging;
import com.snapserve.shared.exception.ApiException;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Stream;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Hiding and unhiding reviews. A hidden review is left out of the pro's page and rating (see {@link
 * ReviewService#VISIBLE_RATINGS_SQL}); ratings are computed when read, so they follow at once.
 */
@Service
public class ReviewModerationService {

  static final String NOT_FOUND = "There is no such review";

  /** Which reviews to list. */
  public enum Visibility {
    ALL(""),
    VISIBLE(" WHERE r.hidden_at IS NULL"),
    HIDDEN(" WHERE r.hidden_at IS NOT NULL");

    private final String where;

    Visibility(String where) {
      this.where = where;
    }
  }

  private final JdbcClient jdbc;
  private final AccountService accounts;
  private final Clock clock;

  ReviewModerationService(JdbcClient jdbc, AccountService accounts, Clock clock) {
    this.jdbc = jdbc;
    this.accounts = accounts;
    this.clock = clock;
  }

  /** One page of reviews, newest first, with full names. */
  @Transactional(readOnly = true)
  public Paging.Page<ModeratedReview> list(Visibility visibility, Paging paging) {
    long total =
        jdbc.sql("SELECT count(*) FROM reviews r" + visibility.where).query(Long.class).single();
    if (total == 0 || paging.offset() >= total) {
      return paging.page(List.of(), total);
    }
    var rows =
        jdbc.sql(
                "SELECT r.id, r.customer_id, r.provider_id, r.rating, r.comment, r.created_at,"
                    + " r.hidden_at, r.hidden_by, rr.body AS reply"
                    + " FROM reviews r LEFT JOIN review_replies rr ON rr.review_id = r.id"
                    + visibility.where
                    + " ORDER BY r.created_at DESC, r.id DESC LIMIT :limit OFFSET :offset")
            .param("limit", paging.size())
            .param("offset", paging.offset())
            .query((rs, n) -> {
              var hiddenAt = rs.getObject("hidden_at", OffsetDateTime.class);
              return new Row(
                  rs.getObject("id", UUID.class),
                  rs.getObject("customer_id", UUID.class),
                  rs.getObject("provider_id", UUID.class),
                  rs.getInt("rating"),
                  rs.getString("comment"),
                  rs.getString("reply"),
                  rs.getObject("created_at", OffsetDateTime.class).toInstant(),
                  hiddenAt == null ? null : hiddenAt.toInstant(),
                  rs.getObject("hidden_by", UUID.class));
            })
            .list();
    var names =
        accounts.displayNames(
            rows.stream()
                .flatMap(row -> Stream.of(row.customerId(), row.providerId(), row.hiddenBy()))
                .filter(Objects::nonNull)
                .toList());
    return paging.page(
        rows.stream()
            .map(row ->
                new ModeratedReview(
                    row.id(),
                    names.getOrDefault(row.customerId(), ""),
                    row.providerId(),
                    names.getOrDefault(row.providerId(), ""),
                    row.rating(),
                    row.comment(),
                    row.reply(),
                    row.createdAt(),
                    row.hiddenAt(),
                    row.hiddenBy() == null ? null : names.get(row.hiddenBy())))
            .toList(),
        total);
  }

  @Transactional(readOnly = true)
  public long hiddenCount() {
    return jdbc.sql("SELECT count(*) FROM reviews r" + Visibility.HIDDEN.where)
        .query(Long.class)
        .single();
  }

  /**
   * Hides a review and records who did. Hiding a hidden review keeps the first record.
   *
   * @throws ApiException 404 when there is no such review
   */
  @Transactional
  public void hide(UUID reviewId, UUID adminId) {
    requireExists(reviewId);
    jdbc.sql(
            "UPDATE reviews SET hidden_at = :now, hidden_by = :admin, updated_at = :now"
                + " WHERE id = :id AND hidden_at IS NULL")
        .param("now", clock.instant().atOffset(ZoneOffset.UTC))
        .param("admin", adminId)
        .param("id", reviewId)
        .update();
  }

  /**
   * Shows a hidden review again. Repeating it changes nothing.
   *
   * @throws ApiException 404 when there is no such review
   */
  @Transactional
  public void unhide(UUID reviewId) {
    requireExists(reviewId);
    jdbc.sql(
            "UPDATE reviews SET hidden_at = NULL, hidden_by = NULL, updated_at = :now"
                + " WHERE id = :id AND hidden_at IS NOT NULL")
        .param("now", clock.instant().atOffset(ZoneOffset.UTC))
        .param("id", reviewId)
        .update();
  }

  private void requireExists(UUID reviewId) {
    var found =
        jdbc.sql("SELECT count(*) FROM reviews WHERE id = :id")
            .param("id", reviewId)
            .query(Long.class)
            .single();
    if (found == 0) {
      throw new ApiException(HttpStatus.NOT_FOUND, NOT_FOUND);
    }
  }

  private record Row(
      UUID id,
      UUID customerId,
      UUID providerId,
      int rating,
      String comment,
      String reply,
      Instant createdAt,
      Instant hiddenAt,
      UUID hiddenBy) {}

  /** A review as a moderator sees it. {@code hiddenAt} is null while it is visible. */
  public record ModeratedReview(
      UUID id,
      String customerName,
      UUID providerId,
      String proName,
      int rating,
      String comment,
      String reply,
      Instant createdAt,
      Instant hiddenAt,
      String hiddenByName) {}
}
