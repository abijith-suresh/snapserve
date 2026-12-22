package com.snapserve.review;

import static com.snapserve.support.TestMarketplace.KOCHI;
import static com.snapserve.support.TestMarketplace.PLUMBING;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.snapserve.support.PostgresTestConfig;
import com.snapserve.support.TestAccounts;
import com.snapserve.support.TestAccounts.SignedIn;
import com.snapserve.support.TestMarketplace;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.event.TransactionalEventListener;

/** Reviewing completed jobs and replying to reviews over HTTP, against a real Postgres. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import({PostgresTestConfig.class, ReviewIntegrationTest.Probes.class})
class ReviewIntegrationTest {

  private static final MediaType PROBLEM_JSON = MediaType.valueOf("application/problem+json");
  private static final Instant START = Instant.parse("2026-01-05T04:30:00Z");

  /** Listens as a notification handler would: only for reviews whose transaction committed. */
  static class Probe {
    final List<ReviewPosted> committed = new CopyOnWriteArrayList<>();

    @TransactionalEventListener
    void afterCommit(ReviewPosted event) {
      committed.add(event);
    }
  }

  @TestConfiguration(proxyBeanMethods = false)
  static class Probes {
    @Bean
    Probe reviewProbe() {
      return new Probe();
    }
  }

  @Autowired MockMvc mockMvc;
  @Autowired JdbcTemplate jdbc;
  @Autowired Probe probe;

  TestMarketplace market;
  SignedIn pro;
  SignedIn customer;
  UUID tap;
  UUID job;

  @BeforeEach
  void setUp() throws Exception {
    market = new TestMarketplace(mockMvc, jdbc);
    pro = market.pro("Ravi Kumar", "Licensed plumber", KOCHI);
    tap = market.fixed(pro, PLUMBING, "Fix a leaking tap", 499, 60);
    customer = TestAccounts.customer(mockMvc);
    job = booking("COMPLETED", 0);
    probe.committed.clear();
  }

  @Test
  void theCustomerReviewsACompletedJobAndBothSidesSeeIt() throws Exception {
    detail(customer, job)
        .andExpect(jsonPath("$.canReview").value(true))
        .andExpect(jsonPath("$.canReply").value(false))
        .andExpect(jsonPath("$.review").doesNotExist());
    detail(pro, job)
        .andExpect(jsonPath("$.canReview").value(false))
        .andExpect(jsonPath("$.canReply").value(false));

    review(customer, job, "{\"rating\": 4, \"comment\": \"  Quick and tidy.  \"}")
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.rating").value(4))
        .andExpect(jsonPath("$.comment").value("Quick and tidy."))
        .andExpect(jsonPath("$.hidden").value(false))
        .andExpect(jsonPath("$.reply").doesNotExist());

    detail(customer, job)
        .andExpect(jsonPath("$.canReview").value(false))
        .andExpect(jsonPath("$.review.rating").value(4));
    detail(pro, job)
        .andExpect(jsonPath("$.canReply").value(true))
        .andExpect(jsonPath("$.review.comment").value("Quick and tidy."));
    mockMvc
        .perform(get("/api/v1/providers/" + pro.id()))
        .andExpect(jsonPath("$.rating.count").value(1))
        .andExpect(jsonPath("$.rating.average").value(4.0));
    assertThat(probe.committed)
        .singleElement()
        .satisfies(event -> {
          assertThat(event.bookingId()).isEqualTo(job);
          assertThat(event.customerId()).isEqualTo(customer.id());
          assertThat(event.providerId()).isEqualTo(pro.id());
          assertThat(event.rating()).isEqualTo(4);
        });
  }

  @Test
  void aBlankCommentMeansNoneAndAReviewCanBeOnlyARating() throws Exception {
    review(customer, job, "{\"rating\": 5, \"comment\": \" \\n \"}")
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.comment").doesNotExist());
    reply(pro, job, "{\"body\": \"Thank you!\"}").andExpect(status().isCreated());
    mockMvc
        .perform(get("/api/v1/providers/" + pro.id() + "/reviews"))
        .andExpect(jsonPath("$.items[0].rating").value(5))
        .andExpect(jsonPath("$.items[0].comment").doesNotExist())
        .andExpect(jsonPath("$.items[0].reply.body").value("Thank you!"));
  }

  @Test
  void ratingsAndTextLengthsAreChecked() throws Exception {
    for (var body : List.of("{}", "{\"rating\": 0}", "{\"rating\": 6}")) {
      assertProblem(review(customer, job, body), 400)
          .andExpect(jsonPath("$.fieldErrors.rating").isNotEmpty());
    }
    assertProblem(
            review(customer, job, "{\"rating\": 3, \"comment\": \"" + "x".repeat(1001) + "\"}"),
            400)
        .andExpect(jsonPath("$.fieldErrors.comment").isNotEmpty());
    review(customer, job, "{\"rating\": 1, \"comment\": \"" + "x".repeat(1000) + "\"}")
        .andExpect(status().isCreated());
    var emSpaces = "{\"body\": \"\\u2003\\u2003\"}";
    var tooLong = "{\"body\": \"" + "x".repeat(1001) + "\"}";
    for (var body : List.of("{}", "{\"body\": \"  \"}", emSpaces, tooLong)) {
      assertProblem(reply(pro, job, body), 400)
          .andExpect(jsonPath("$.fieldErrors.body").isNotEmpty());
    }
  }

  @Test
  void onlyACompletedJobCanBeReviewedAndOnlyOnce() throws Exception {
    int hour = 2;
    for (var status : List.of("REQUESTED", "CONFIRMED", "DECLINED", "CANCELLED", "EXPIRED")) {
      var open = booking(status, hour += 2);
      detail(customer, open).andExpect(jsonPath("$.canReview").value(false));
      assertProblem(review(customer, open, "{\"rating\": 5}"), 409)
          .andExpect(jsonPath("$.detail").value(ReviewWritingService.NOT_COMPLETED));
    }

    review(customer, job, "{\"rating\": 5}").andExpect(status().isCreated());
    assertProblem(review(customer, job, "{\"rating\": 1}"), 409)
        .andExpect(jsonPath("$.detail").value(ReviewWritingService.ALREADY_REVIEWED));
    detail(customer, job).andExpect(jsonPath("$.review.rating").value(5));
    assertThat(probe.committed).hasSize(1);
  }

  @Test
  void onlyTheBookingsCustomerReviewsIt() throws Exception {
    var body = "{\"rating\": 5}";
    var otherCustomer = TestAccounts.customer(mockMvc);
    var otherPro = TestAccounts.pro(mockMvc, "Meena Iyer");
    var admin = TestAccounts.admin(mockMvc);

    for (var account : List.of(otherCustomer, pro, otherPro, admin)) {
      assertNotFound(review(account, job, body));
    }
    assertNotFound(review(customer, UUID.randomUUID(), body));
    assertProblem(review(null, job, body), 401);
    market.suspend(customer);
    assertProblem(review(customer, job, body), 403);
    assertThat(reviewRows(job)).isZero();
  }

  @Test
  void onlyTheBookingsProRepliesAndOnlyOnce() throws Exception {
    var body = "{\"body\": \"  Glad to help.  \"}";
    assertProblem(reply(pro, job, body), 409)
        .andExpect(jsonPath("$.detail").value(ReviewWritingService.NO_REVIEW));
    review(customer, job, "{\"rating\": 5}").andExpect(status().isCreated());

    var otherCustomer = TestAccounts.customer(mockMvc);
    var otherPro = TestAccounts.pro(mockMvc, "Meena Iyer");
    var admin = TestAccounts.admin(mockMvc);
    for (var account : List.of(customer, otherCustomer, otherPro, admin)) {
      assertNotFound(reply(account, job, body));
    }
    assertNotFound(reply(pro, UUID.randomUUID(), body));
    assertProblem(reply(null, job, body), 401);

    reply(pro, job, body)
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.reply.body").value("Glad to help."));
    assertProblem(reply(pro, job, "{\"body\": \"Again\"}"), 409)
        .andExpect(jsonPath("$.detail").value(ReviewWritingService.ALREADY_REPLIED));
    detail(customer, job).andExpect(jsonPath("$.review.reply.body").value("Glad to help."));
    detail(pro, job).andExpect(jsonPath("$.canReply").value(false));
  }

  @Test
  void aSuspendedProCanStillBeReviewedButCannotReply() throws Exception {
    market.suspend(pro);
    review(customer, job, "{\"rating\": 2}").andExpect(status().isCreated());
    assertProblem(reply(pro, job, "{\"body\": \"Sorry\"}"), 403);
  }

  @Test
  void aSuspendedCustomersReviewStaysAndCanBeAnswered() throws Exception {
    review(customer, job, "{\"rating\": 4}").andExpect(status().isCreated());
    market.suspend(customer);
    reply(pro, job, "{\"body\": \"Thanks\"}").andExpect(status().isCreated());
  }

  @Test
  void aHiddenReviewLeavesTheRatingAndCannotBeAnswered() throws Exception {
    review(customer, job, "{\"rating\": 1, \"comment\": \"Abuse\"}")
        .andExpect(status().isCreated());
    jdbc.update("UPDATE reviews SET hidden_at = now() WHERE booking_id = ?", job);

    mockMvc
        .perform(get("/api/v1/providers/" + pro.id()))
        .andExpect(jsonPath("$.rating.count").value(0))
        .andExpect(jsonPath("$.rating.average").doesNotExist());
    mockMvc
        .perform(get("/api/v1/providers/" + pro.id() + "/reviews"))
        .andExpect(jsonPath("$.totalItems").value(0));
    // Both people on the booking still see it, marked, and nobody can add to it.
    detail(customer, job)
        .andExpect(jsonPath("$.review.hidden").value(true))
        .andExpect(jsonPath("$.canReview").value(false));
    detail(pro, job).andExpect(jsonPath("$.canReply").value(false));
    assertProblem(reply(pro, job, "{\"body\": \"No\"}"), 409)
        .andExpect(jsonPath("$.detail").value(ReviewWritingService.HIDDEN));
    assertProblem(review(customer, job, "{\"rating\": 5}"), 409);
    mine(pro, "").andExpect(jsonPath("$.items[0].review.hidden").value(true));
    mine(pro, "?needsReply=true").andExpect(jsonPath("$.totalItems").value(0));
  }

  @Test
  void theProSeesUnansweredReviewsFirst() throws Exception {
    var answered = booking("COMPLETED", 2);
    var newest = booking("COMPLETED", 4);
    review(customer, job, "{\"rating\": 3}").andExpect(status().isCreated());
    review(customer, answered, "{\"rating\": 4}").andExpect(status().isCreated());
    reply(pro, answered, "{\"body\": \"Thanks\"}").andExpect(status().isCreated());
    review(customer, newest, "{\"rating\": 5}").andExpect(status().isCreated());

    var ids = JsonPath.<List<String>>read(text(mine(pro, "")), "$.items[*].bookingId");
    assertThat(ids).containsExactly(newest.toString(), job.toString(), answered.toString());
    mine(pro, "")
        .andExpect(jsonPath("$.items[0].customerName").value("Asha Rao"))
        .andExpect(jsonPath("$.items[0].serviceTitle").value("Job"))
        .andExpect(jsonPath("$.items[0].timeZone").value("Asia/Kolkata"))
        .andExpect(jsonPath("$.items[2].review.reply.body").value("Thanks"));
    mine(pro, "?needsReply=true&size=1")
        .andExpect(jsonPath("$.totalItems").value(2))
        .andExpect(jsonPath("$.items[0].bookingId").value(newest.toString()));
    assertProblem(mine(pro, "?size=51"), 400);

    mine(TestAccounts.pro(mockMvc, "Meena Iyer"), "").andExpect(jsonPath("$.totalItems").value(0));
    assertProblem(mine(customer, ""), 403);
    assertProblem(mine(TestAccounts.admin(mockMvc), ""), 403);
    assertProblem(mine(null, ""), 401);
    market.suspend(pro);
    assertProblem(mine(pro, ""), 403);
  }

  @Test
  void theCustomersListSaysWhichJobsAwaitAReview() throws Exception {
    mockMvc
        .perform(
            get("/api/v1/bookings?group=PAST").header(HttpHeaders.AUTHORIZATION, customer.bearer()))
        .andExpect(jsonPath("$.items[0].canReview").value(true));
  }

  @Test
  void ofTwoReviewsSentAtOnceExactlyOneWins() throws Exception {
    for (int round = 0; round < 5; round++) {
      var target = booking("COMPLETED", 10 + 2 * round);
      probe.committed.clear();
      var codes = atOnce(() -> code(review(customer, target, "{\"rating\": 5}")));
      assertThat(codes).containsExactlyInAnyOrder(201, 409);
      assertThat(reviewRows(target)).isOne();
      assertThat(probe.committed).hasSize(1);
      assertThat(atOnce(() -> code(reply(pro, target, "{\"body\": \"Thanks\"}"))))
          .containsExactlyInAnyOrder(201, 409);
    }
  }

  /** Runs the same call on two threads released together. */
  private static List<Integer> atOnce(Callable<Integer> call) throws Exception {
    try (var pool = Executors.newFixedThreadPool(2)) {
      var codes = new ArrayList<Integer>();
      for (var future : pool.invokeAll(List.of(call, call), 30, TimeUnit.SECONDS)) {
        codes.add(future.get());
      }
      return codes;
    }
  }

  /** A booking of this customer and pro, {@code hours} after a fixed time in the past. */
  private UUID booking(String status, int hours) {
    var start = START.plusSeconds(hours * 3600L);
    return market.booking(customer.id(), pro.id(), tap, status, start, start.plusSeconds(3600));
  }

  private int reviewRows(UUID bookingId) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM reviews WHERE booking_id = ?", Integer.class, bookingId);
  }

  private ResultActions review(SignedIn account, UUID id, String body) throws Exception {
    return send(account, "/api/v1/bookings/" + id + "/review", body);
  }

  private ResultActions reply(SignedIn account, UUID id, String body) throws Exception {
    return send(account, "/api/v1/bookings/" + id + "/review/reply", body);
  }

  private ResultActions send(SignedIn account, String path, String body) throws Exception {
    var request = post(path).contentType(MediaType.APPLICATION_JSON).content(body);
    if (account != null) {
      request.header(HttpHeaders.AUTHORIZATION, account.bearer());
    }
    return mockMvc.perform(request);
  }

  private ResultActions detail(SignedIn account, UUID id) throws Exception {
    return mockMvc
        .perform(get("/api/v1/bookings/" + id).header(HttpHeaders.AUTHORIZATION, account.bearer()))
        .andExpect(status().isOk());
  }

  private ResultActions mine(SignedIn account, String query) throws Exception {
    var request = get("/api/v1/providers/me/reviews" + query);
    if (account != null) {
      request.header(HttpHeaders.AUTHORIZATION, account.bearer());
    }
    return mockMvc.perform(request);
  }

  private static int code(ResultActions actions) {
    return actions.andReturn().getResponse().getStatus();
  }

  private static String text(ResultActions actions) throws Exception {
    return actions.andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
  }

  private static ResultActions assertProblem(ResultActions actions, int status) throws Exception {
    return actions
        .andExpect(status().is(status))
        .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON))
        .andExpect(jsonPath("$.status").value(status))
        .andExpect(jsonPath("$.detail").isNotEmpty());
  }

  private static void assertNotFound(ResultActions actions) throws Exception {
    assertProblem(actions, 404).andExpect(jsonPath("$.detail").value("There is no such booking"));
  }
}
