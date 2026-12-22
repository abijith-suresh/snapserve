package com.snapserve.booking;

import java.util.List;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Booking totals for the admin overview, each one grouped query. */
@Service
@Transactional(readOnly = true)
public class BookingStatsService {

  private final JdbcClient jdbc;

  BookingStatsService(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /** How many bookings are in each status, in lifecycle order; statuses with none count 0. */
  public List<StatusCount> countsByStatus() {
    var counts =
        jdbc.sql("SELECT status, count(*) AS n FROM bookings GROUP BY status")
            .query((rs, n) ->
                new StatusCount(BookingStatus.valueOf(rs.getString("status")), rs.getLong("n")))
            .list();
    return List.of(BookingStatus.values()).stream()
        .map(status ->
            counts.stream()
                .filter(count -> count.status() == status)
                .findFirst()
                .orElse(new StatusCount(status, 0)))
        .toList();
  }

  /**
   * The categories with the most bookings, whatever became of them. Grouped on the slug each
   * booking copied, which never changes, so a renamed category is still one category.
   */
  public List<CategoryCount> topCategories(int limit) {
    return jdbc.sql(
            "SELECT category_slug, count(*) AS n FROM bookings GROUP BY category_slug"
                + " ORDER BY n DESC, category_slug LIMIT :limit")
        .param("limit", limit)
        .query((rs, n) -> new CategoryCount(rs.getString("category_slug"), rs.getLong("n")))
        .list();
  }

  public record StatusCount(BookingStatus status, long count) {}

  public record CategoryCount(String slug, long count) {}
}
