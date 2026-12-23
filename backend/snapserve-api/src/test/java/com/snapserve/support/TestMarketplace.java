package com.snapserve.support;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.snapserve.support.TestAccounts.SignedIn;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Arrays;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;

/** Builds pros, offerings, bookings and reviews for discovery tests. */
public final class TestMarketplace {

  public static final String PLUMBING = "10000000-0000-4000-8000-000000000001";
  public static final String ELECTRICAL = "10000000-0000-4000-8000-000000000002";
  public static final String CLEANING = "10000000-0000-4000-8000-000000000003";
  public static final String BENGALURU = "20000000-0000-4000-8000-000000000001";
  public static final String KOCHI = "20000000-0000-4000-8000-000000000005";

  private final MockMvc mockMvc;
  private final JdbcTemplate jdbc;

  public TestMarketplace(MockMvc mockMvc, JdbcTemplate jdbc) {
    this.mockMvc = mockMvc;
    this.jdbc = jdbc;
  }

  /** A pro with a complete profile serving the given cities, and no services yet. */
  public SignedIn pro(String displayName, String headline, String... cityIds) throws Exception {
    var pro = TestAccounts.pro(mockMvc, displayName);
    var cities =
        Arrays.stream(cityIds).map(id -> "\"" + id + "\"").collect(Collectors.joining(","));
    mockMvc
        .perform(
            put("/api/v1/providers/me/profile")
                .header(HttpHeaders.AUTHORIZATION, pro.bearer())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"displayName": "%s", "headline": "%s", "bio": "Careful, tidy work.",
                     "phone": "+91 98765 43210", "yearsExperience": 7, "cityIds": [%s]}
                    """
                        .formatted(displayName, headline, cities)))
        .andExpect(status().isOk());
    return pro;
  }

  /**
   * Adds a FIXED service, which also completes onboarding; returns its id. Like {@link #hourly}, it
   * approves the pro too, so customers can see them; {@link #underReview} undoes that.
   */
  public UUID fixed(SignedIn pro, String categoryId, String title, int price, int minutes)
      throws Exception {
    return offering(
        pro,
        """
        {"categoryId": "%s", "title": "%s", "pricingType": "FIXED", "price": %d,
         "durationMinutes": %d}
        """
            .formatted(categoryId, title, price, minutes));
  }

  /** Adds an HOURLY service; returns its id. */
  public UUID hourly(SignedIn pro, String categoryId, String title, int rate, int minimum)
      throws Exception {
    return offering(
        pro,
        """
        {"categoryId": "%s", "title": "%s", "pricingType": "HOURLY", "price": %d,
         "minimumDurationMinutes": %d}
        """
            .formatted(categoryId, title, rate, minimum));
  }

  public void pause(SignedIn pro, UUID offeringId) throws Exception {
    mockMvc
        .perform(
            patch("/api/v1/providers/me/offerings/" + offeringId)
                .header(HttpHeaders.AUTHORIZATION, pro.bearer())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"active\": false}"))
        .andExpect(status().isOk());
  }

  /** Replaces the pro's week with the given JSON intervals array. */
  public void hours(SignedIn pro, String intervals) throws Exception {
    mockMvc
        .perform(
            put("/api/v1/providers/me/working-hours")
                .header(HttpHeaders.AUTHORIZATION, pro.bearer())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"intervals\": " + intervals + "}"))
        .andExpect(status().isOk());
  }

  public void suspend(SignedIn account) {
    jdbc.update("UPDATE accounts SET suspended_at = now() WHERE id = ?", account.id());
  }

  /** Puts an onboarded pro back where set-up leaves them: waiting for the admin. */
  public void underReview(SignedIn pro) {
    jdbc.update(
        "UPDATE provider_profiles SET approved_at = NULL, approved_by = NULL WHERE account_id = ?",
        pro.id());
  }

  /** A completed one-hour booking by a new customer, reviewed with {@code rating}. */
  public UUID review(SignedIn pro, UUID offeringId, int rating, String comment) throws Exception {
    var customer = TestAccounts.customer(mockMvc);
    var start = Instant.parse("2026-01-05T04:30:00Z");
    var bookingId =
        booking(customer.id(), pro.id(), offeringId, "COMPLETED", start, start.plusSeconds(3600));
    var reviewId = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO reviews (id, booking_id, customer_id, provider_id, rating, comment)"
            + " VALUES (?, ?, ?, ?, ?, ?)",
        reviewId,
        bookingId,
        customer.id(),
        pro.id(),
        rating,
        comment);
    return reviewId;
  }

  /** A booking straight into the table, as the booking flow will create one. */
  public UUID booking(
      UUID customerId,
      UUID providerId,
      UUID offeringId,
      String status,
      Instant start,
      Instant end) {
    var id = UUID.randomUUID();
    var minutes = (int) ((end.getEpochSecond() - start.getEpochSecond()) / 60);
    var done = status.equals("COMPLETED") || status.equals("CONFIRMED");
    jdbc.update(
        """
        INSERT INTO bookings (id, customer_id, provider_id, offering_id, status, scheduled_start,
            scheduled_end, offering_title, category_slug, category_name, pricing_type, unit_price,
            duration_minutes, agreed_price, currency, service_address_line1, service_city,
            service_postal_code, confirmed_at, completed_at, cancelled_at, cancelled_by, declined_at,
            expired_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'Job', 'plumbing', 'Plumbing', 'FIXED', 500, ?, 500, 'INR',
            '1 MG Road', 'Kochi', '682001', ?, ?, ?, ?, ?, ?)
        """,
        id,
        customerId,
        providerId,
        offeringId,
        status,
        java.sql.Timestamp.from(start),
        java.sql.Timestamp.from(end),
        minutes,
        done ? java.sql.Timestamp.from(start) : null,
        status.equals("COMPLETED") ? java.sql.Timestamp.from(end) : null,
        status.equals("CANCELLED") ? java.sql.Timestamp.from(start) : null,
        status.equals("CANCELLED") ? "CUSTOMER" : null,
        status.equals("DECLINED") ? java.sql.Timestamp.from(start) : null,
        status.equals("EXPIRED") ? java.sql.Timestamp.from(start) : null);
    return id;
  }

  /** The id of a new customer account, for bookings. */
  public UUID customer() throws Exception {
    return TestAccounts.customer(mockMvc).id();
  }

  private UUID offering(SignedIn pro, String body) throws Exception {
    var json =
        mockMvc
            .perform(
                post("/api/v1/providers/me/offerings")
                    .header(HttpHeaders.AUTHORIZATION, pro.bearer())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(body))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString(StandardCharsets.UTF_8);
    jdbc.update(
        "UPDATE provider_profiles SET approved_at = now()"
            + " WHERE account_id = ? AND onboarding_completed_at IS NOT NULL"
            + " AND approved_at IS NULL AND sent_back_at IS NULL",
        pro.id());
    return UUID.fromString(JsonPath.read(json, "$.id"));
  }
}
