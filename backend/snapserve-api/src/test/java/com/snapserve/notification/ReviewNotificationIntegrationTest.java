package com.snapserve.notification;

import static com.snapserve.support.TestMarketplace.KOCHI;
import static com.snapserve.support.TestMarketplace.PLUMBING;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.snapserve.review.ReviewPosted;
import com.snapserve.support.PostgresTestConfig;
import com.snapserve.support.TestAccounts;
import com.snapserve.support.TestAccounts.SignedIn;
import com.snapserve.support.TestMail;
import com.snapserve.support.TestMarketplace;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The pro's news of a review, in the app and by email. Notifications are delivered in order on one
 * thread, so a later review's arrival proves that whatever came before it has been dealt with.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import({PostgresTestConfig.class, TestMail.class})
class ReviewNotificationIntegrationTest {

  private static final Instant START = Instant.parse("2026-01-05T04:30:00Z");

  @Autowired MockMvc mockMvc;
  @Autowired JdbcTemplate jdbc;
  @Autowired ApplicationEventPublisher events;
  @Autowired PlatformTransactionManager transactionManager;

  TestMarketplace market;
  SignedIn pro;
  SignedIn customer;
  UUID tap;
  String proEmail;

  @BeforeEach
  void setUp() throws Exception {
    market = new TestMarketplace(mockMvc, jdbc);
    pro = market.pro("Ravi Kumar", "Licensed plumber", KOCHI);
    tap = market.fixed(pro, PLUMBING, "Fix a leaking tap", 499, 60);
    customer = TestAccounts.customer(mockMvc);
    proEmail =
        jdbc.queryForObject("SELECT email FROM accounts WHERE id = ?", String.class, pro.id());
  }

  @Test
  void eachReviewSendsTheProOneNotificationAndOneEmail() throws Exception {
    var job = booking(0);
    var open =
        market.booking(
            customer.id(),
            pro.id(),
            tap,
            "CONFIRMED",
            START.plusSeconds(7200),
            START.plusSeconds(10800));
    review(customer, job, "{\"rating\": 4, \"comment\": \"Quick and tidy\"}", 201);
    // Everything that fails to post says nothing.
    review(customer, job, "{\"rating\": 5}", 409);
    review(customer, open, "{\"rating\": 5}", 409);
    review(customer, booking(4), "{\"rating\": 9}", 400);
    review(TestAccounts.customer(mockMvc), booking(6), "{\"rating\": 5}", 404);

    var mail = TestMail.await(proEmail, 1);
    assertThat(mail.getSubject()).isEqualTo("You have a new review · SnapServe");
    var text = TestMail.part(mail, "text/plain");
    assertThat(text)
        .contains("New review from Asha Rao", "4 out of 5", "Quick and tidy")
        .contains("/pro/bookings/" + job);

    review(customer, booking(8), "{\"rating\": 5}", 201);
    TestMail.await(proEmail, 2);
    assertThat(TestMail.to(proEmail)).hasSize(2);
    assertThat(notified(pro)).containsExactlyInAnyOrder("REVIEW_POSTED", "REVIEW_POSTED");
    assertThat(notified(customer)).isEmpty();
  }

  @Test
  void aReviewHiddenBeforeDeliveryOrRolledBackSendsNothing() throws Exception {
    var hidden = booking(0);
    var reviewId = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO reviews (id, booking_id, customer_id, provider_id, rating, hidden_at)"
            + " VALUES (?, ?, ?, ?, 1, now())",
        reviewId,
        hidden,
        customer.id(),
        pro.id());
    var transaction = new TransactionTemplate(transactionManager);
    transaction.executeWithoutResult(status ->
        events.publishEvent(new ReviewPosted(reviewId, hidden, customer.id(), pro.id(), 1)));
    transaction.executeWithoutResult(status -> {
      events.publishEvent(new ReviewPosted(reviewId, hidden, customer.id(), pro.id(), 1));
      status.setRollbackOnly();
    });

    review(customer, booking(2), "{\"rating\": 5}", 201);
    TestMail.await(proEmail, 1);
    assertThat(TestMail.to(proEmail)).hasSize(1);
    assertThat(notified(pro)).hasSize(1);
  }

  private UUID booking(int hours) {
    var start = START.plusSeconds(hours * 3600L);
    return market.booking(
        customer.id(), pro.id(), tap, "COMPLETED", start, start.plusSeconds(3600));
  }

  private void review(SignedIn who, UUID id, String body, int expected) throws Exception {
    mockMvc
        .perform(
            post("/api/v1/bookings/" + id + "/review")
                .header(HttpHeaders.AUTHORIZATION, who.bearer())
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
        .andExpect(status().is(expected));
  }

  private List<String> notified(SignedIn who) {
    return jdbc.queryForList(
        "SELECT type FROM notifications WHERE recipient_id = ?", String.class, who.id());
  }
}
