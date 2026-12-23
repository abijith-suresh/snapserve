package com.snapserve.booking;

import static com.snapserve.support.TestMarketplace.BENGALURU;
import static com.snapserve.support.TestMarketplace.KOCHI;
import static com.snapserve.support.TestMarketplace.PLUMBING;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.snapserve.support.PostgresTestConfig;
import com.snapserve.support.TestAccounts;
import com.snapserve.support.TestAccounts.SignedIn;
import com.snapserve.support.TestMarketplace;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import javax.sql.DataSource;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * Moving bookings along over HTTP against a real Postgres: every transition, who may make it, the
 * event it publishes, expiry, and what happens when two arrive at once.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import({PostgresTestConfig.class, BookingManagementIntegrationTest.Probes.class})
class BookingManagementIntegrationTest {

  static final String BOOKINGS = "/api/v1/bookings";
  static final ZoneId ZONE = ZoneId.of("Asia/Kolkata");
  static final MediaType PROBLEM_JSON = MediaType.valueOf("application/problem+json");
  static final List<String> ACTIONS = List.of("accept", "decline", "cancel", "complete");

  /** A clock a single thread can move, to stand before or after a booking's start. */
  static final class ThreadClock extends Clock {
    static final ThreadLocal<Instant> NOW = new ThreadLocal<>();

    @Override
    public Instant instant() {
      var fixed = NOW.get();
      return fixed == null ? Instant.now() : fixed;
    }

    @Override
    public ZoneId getZone() {
      return ZoneOffset.UTC;
    }

    @Override
    public Clock withZone(ZoneId zone) {
      return this;
    }
  }

  /** Listens as a notification handler would, and lets a test act inside a transition. */
  static class Probe {
    /** Events whose transaction committed. */
    final List<BookingEvent> committed = new CopyOnWriteArrayList<>();

    volatile Consumer<BookingEvent> during = event -> {};

    @EventListener
    void inside(BookingEvent event) {
      during.accept(event);
    }

    @TransactionalEventListener
    void afterCommit(BookingEvent event) {
      committed.add(event);
    }
  }

  @TestConfiguration(proxyBeanMethods = false)
  static class Probes {
    @Bean
    @Primary
    Clock threadClock() {
      return new ThreadClock();
    }

    @Bean
    Probe probe() {
      return new Probe();
    }
  }

  @Autowired MockMvc mockMvc;
  @Autowired JdbcTemplate jdbc;
  @Autowired DataSource dataSource;
  @Autowired Probe probe;
  @Autowired BookingService service;
  @Autowired BookingExpiryJob job;

  TestMarketplace market;
  SignedIn pro;
  SignedIn customer;
  UUID tap;
  ZonedDateTime day;

  @BeforeEach
  void setUp() throws Exception {
    market = new TestMarketplace(mockMvc, jdbc);
    pro = market.pro("Ravi Kumar", "Licensed plumber", KOCHI, BENGALURU);
    tap = market.fixed(pro, PLUMBING, "Fix a leaking tap", 499, 60);
    var week = new ArrayList<String>();
    for (int d = 1; d <= 7; d++) {
      week.add("{\"dayOfWeek\": " + d + ", \"start\": \"09:00\", \"end\": \"18:00\"}");
    }
    market.hours(pro, week.toString());
    customer = TestAccounts.customer(mockMvc);
    day = ZonedDateTime.now(ZONE).plusDays(5).truncatedTo(ChronoUnit.DAYS);
    probe.committed.clear();
  }

  @AfterEach
  void reset() {
    probe.during = event -> {};
    ThreadClock.NOW.remove();
  }

  @Test
  void theProAcceptsAndBothSidesSeeTheSameStatusAndTimeline() throws Exception {
    var id = booking("REQUESTED", at(10));

    assertThat(actions(customer, id)).containsExactly("CANCEL");
    assertThat(actions(pro, id)).containsExactly("ACCEPT", "DECLINE");

    act(pro, id, "accept")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("CONFIRMED"))
        .andExpect(jsonPath("$.timeline[0].status").value("REQUESTED"))
        .andExpect(jsonPath("$.timeline[1].status").value("CONFIRMED"))
        .andExpect(jsonPath("$.timeline[1].at").isNotEmpty())
        .andExpect(jsonPath("$.actions[0]").value("CANCEL"));

    var forCustomer = body(customer, id);
    var forPro = body(pro, id);
    assertThat(JsonPath.<Object>read(forCustomer, "$.timeline"))
        .isEqualTo(JsonPath.<Object>read(forPro, "$.timeline"));
    assertThat(JsonPath.<String>read(forCustomer, "$.status")).isEqualTo("CONFIRMED");

    assertOneEvent(BookingConfirmed.class, id, BookingParty.PROVIDER);
  }

  @Test
  void aDeclinedRequestShowsTheNoteAndFreesItsTime() throws Exception {
    var id = booking("REQUESTED", at(10));
    assertThat(offeredStarts()).doesNotContain(at(10).toString());

    act(pro, id, "decline", "{\"note\": \"  Fully booked that week.  \"}")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("DECLINED"))
        .andExpect(jsonPath("$.declineNote").value("Fully booked that week."))
        .andExpect(jsonPath("$.actions").isEmpty());

    assertThat(JsonPath.<String>read(body(customer, id), "$.declineNote"))
        .isEqualTo("Fully booked that week.");
    assertThat(offeredStarts()).contains(at(10).toString());
    assertOneEvent(BookingDeclined.class, id, BookingParty.PROVIDER);
  }

  @Test
  void aNoteIsOptionalAndBounded() throws Exception {
    var id = booking("REQUESTED", at(10));
    assertProblem(act(pro, id, "decline", "{\"note\": \"" + "x".repeat(501) + "\"}"), 400)
        .andExpect(jsonPath("$.fieldErrors.note").isNotEmpty());
    act(pro, id, "decline")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.declineNote").doesNotExist());
  }

  @Test
  void theCustomerCancelsARequestOrAConfirmedBookingBeforeItStarts() throws Exception {
    var requested = booking("REQUESTED", at(10));
    var confirmed = booking("CONFIRMED", at(12));

    for (var id : List.of(requested, confirmed)) {
      probe.committed.clear();
      act(customer, id, "cancel")
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.status").value("CANCELLED"))
          .andExpect(jsonPath("$.cancellation.by").value("CUSTOMER"))
          .andExpect(jsonPath("$.cancellation.reason").doesNotExist());
      assertOneEvent(BookingCancelled.class, id, BookingParty.CUSTOMER);
    }
    assertThat(offeredStarts()).contains(at(10).toString(), at(12).toString());

    var started = booking("CONFIRMED", Instant.now().minus(10, ChronoUnit.MINUTES));
    probe.committed.clear();
    assertProblem(act(customer, started, "cancel"), 409)
        .andExpect(jsonPath("$.detail").value(BookingLifecycle.TOO_LATE_TO_CANCEL))
        .andExpect(jsonPath("$.bookingStatus").value("CONFIRMED"));
    assertThat(probe.committed).isEmpty();
  }

  @Test
  void theProCancelsAConfirmedBookingOnlyWithAReason() throws Exception {
    var id = booking("CONFIRMED", at(10));

    for (var body : List.of("{}", "{\"reason\": \"   \"}")) {
      assertProblem(act(pro, id, "cancel", body), 400)
          .andExpect(jsonPath("$.fieldErrors.reason").value(BookingService.REASON_REQUIRED));
    }
    assertThat(statusOf(id)).isEqualTo("CONFIRMED");
    assertThat(probe.committed).isEmpty();

    act(pro, id, "cancel", "{\"reason\": \"Van broke down\"}")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.cancellation.by").value("PROVIDER"))
        .andExpect(jsonPath("$.cancellation.reason").value("Van broke down"));
    assertThat(JsonPath.<String>read(body(customer, id), "$.cancellation.reason"))
        .isEqualTo("Van broke down");
    assertThat(offeredStarts()).contains(at(10).toString());
    assertOneEvent(BookingCancelled.class, id, BookingParty.PROVIDER);

    // A request is declined, not cancelled.
    var request = booking("REQUESTED", at(12));
    assertProblem(act(pro, request, "cancel", "{\"reason\": \"No\"}"), 409)
        .andExpect(jsonPath("$.detail").value(BookingLifecycle.DECLINE_INSTEAD));
  }

  @Test
  void theProCompletesOnlyOnceTheScheduledEndHasPassed() throws Exception {
    var running = booking("CONFIRMED", Instant.now().minus(30, ChronoUnit.MINUTES));
    assertProblem(act(pro, running, "complete"), 409)
        .andExpect(jsonPath("$.detail").value(BookingLifecycle.TOO_EARLY_TO_COMPLETE));
    assertThat(probe.committed).isEmpty();

    var ended = booking("CONFIRMED", Instant.now().minus(3, ChronoUnit.HOURS));
    assertThat(actions(pro, ended)).containsExactly("CANCEL", "COMPLETE");
    act(pro, ended, "complete")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("COMPLETED"))
        .andExpect(jsonPath("$.actions").isEmpty());
    assertOneEvent(BookingCompleted.class, ended, BookingParty.PROVIDER);
  }

  @Test
  void aClosedBookingRefusesEverythingWithItsCurrentStatus() throws Exception {
    var start = at(10);
    for (var closed : List.of("DECLINED", "CANCELLED", "EXPIRED", "COMPLETED")) {
      var id = booking(closed, start);
      for (var action : ACTIONS) {
        assertProblem(act(pro, id, action, "{\"reason\": \"x\"}"), 409)
            .andExpect(jsonPath("$.bookingStatus").value(closed));
      }
      assertProblem(act(customer, id, "cancel"), 409)
          .andExpect(jsonPath("$.bookingStatus").value(closed));
      assertThat(statusOf(id)).isEqualTo(closed);
    }
    assertThat(probe.committed).isEmpty();
  }

  @Test
  void onlyTheRightPersonMayActAndOthersCannotTellTheBookingExists() throws Exception {
    var otherCustomer = TestAccounts.customer(mockMvc);
    var otherPro = market.pro("Meera Nair", "Electrician", KOCHI);
    var admin = TestAccounts.admin(mockMvc);
    var request = booking("REQUESTED", at(10));
    var ended = booking("CONFIRMED", Instant.now().minus(3, ChronoUnit.HOURS));

    for (var id : List.of(request, ended)) {
      for (var action : ACTIONS) {
        assertProblem(mockMvc.perform(post(BOOKINGS + "/" + id + "/" + action)), 401);
        for (var stranger : List.of(otherCustomer, otherPro, admin)) {
          assertNotFound(act(stranger, id, action, "{\"reason\": \"x\"}"));
        }
        // An unknown booking gets the very same answer.
        assertNotFound(act(customer, UUID.randomUUID(), action, "{\"reason\": \"x\"}"));
      }
      // The customer may only cancel.
      for (var action : List.of("accept", "decline", "complete")) {
        assertNotFound(act(customer, id, action));
      }
      assertProblem(mockMvc.perform(get(BOOKINGS + "/" + id)), 401);
      for (var stranger : List.of(otherCustomer, otherPro, admin)) {
        assertNotFound(
            mockMvc.perform(
                get(BOOKINGS + "/" + id).header(HttpHeaders.AUTHORIZATION, stranger.bearer())));
      }
    }
    assertProblem(mockMvc.perform(get(BOOKINGS)), 401);
    assertThat(statusOf(request)).isEqualTo("REQUESTED");
    assertThat(statusOf(ended)).isEqualTo("CONFIRMED");
    assertThat(probe.committed).isEmpty();
  }

  @Test
  void aSuspendedAccountCannotAct() throws Exception {
    var id = booking("REQUESTED", at(10));
    market.suspend(pro);
    market.suspend(customer);

    assertProblem(act(pro, id, "accept"), 403);
    assertProblem(act(customer, id, "cancel"), 403);
    assertThat(statusOf(id)).isEqualTo("REQUESTED");
  }

  @Test
  void unansweredRequestsExpireOnceAndFreeTheirTime() throws Exception {
    var due = booking("REQUESTED", Instant.now().minus(1, ChronoUnit.MINUTES));
    var waiting = booking("REQUESTED", at(10));
    var confirmed = booking("CONFIRMED", Instant.now().minus(2, ChronoUnit.HOURS));

    // Too late to answer, even before the job has run.
    assertProblem(act(pro, due, "accept"), 409)
        .andExpect(jsonPath("$.detail").value(BookingLifecycle.TOO_LATE_TO_ANSWER));

    job.expireDue();
    job.expireDue();

    assertThat(statusOf(due)).isEqualTo("EXPIRED");
    assertThat(statusOf(waiting)).isEqualTo("REQUESTED");
    assertThat(statusOf(confirmed)).isEqualTo("CONFIRMED");
    assertThat(JsonPath.<String>read(body(customer, due), "$.timeline[1].status"))
        .isEqualTo("EXPIRED");
    assertThat(eventsFor(due))
        .singleElement()
        .isInstanceOfSatisfying(BookingExpired.class, event -> assertThat(event.actor()).isEmpty());
    assertThat(eventsFor(waiting)).isEmpty();
  }

  @Test
  void oneBookingThatCannotExpireDoesNotHoldUpTheRest() throws Exception {
    var broken = booking("REQUESTED", Instant.now().minus(3, ChronoUnit.HOURS));
    var fine = booking("REQUESTED", Instant.now().minus(1, ChronoUnit.HOURS));
    probe.during =
        event -> {
          if (event.bookingId().equals(broken)) {
            throw new IllegalStateException("boom");
          }
        };

    job.expireDue();

    assertThat(statusOf(broken)).isEqualTo("REQUESTED");
    assertThat(statusOf(fine)).isEqualTo("EXPIRED");
    assertThat(eventsFor(broken)).isEmpty();
    assertThat(eventsFor(fine)).hasSize(1);

    probe.during = event -> {};
    job.expireDue();
    assertThat(statusOf(broken)).isEqualTo("EXPIRED");
  }

  @Test
  void acceptingWhileTheCustomerWithdrawsLetsExactlyOneThrough() throws Exception {
    for (int round = 0; round < 4; round++) {
      probe.committed.clear();
      var id = booking("REQUESTED", at(9 + round));

      var codes =
          race(
              id,
              () -> code(act(pro, id, "accept")),
              () -> code(act(customer, id, "cancel", "{\"expectedStatus\": \"REQUESTED\"}")));

      assertThat(codes).containsExactlyInAnyOrder(200, 409);
      assertThat(eventsFor(id)).hasSize(1);
      assertThat(statusOf(id)).isIn("CONFIRMED", "CANCELLED");
    }
  }

  @Test
  void aWithdrawalOfARequestThatWasJustAcceptedCancelsNothing() throws Exception {
    var id = booking("REQUESTED", at(10));
    act(pro, id, "accept").andExpect(status().isOk());

    assertProblem(act(customer, id, "cancel", "{\"expectedStatus\": \"REQUESTED\"}"), 409)
        .andExpect(jsonPath("$.detail").value(BookingService.MOVED_ON))
        .andExpect(jsonPath("$.bookingStatus").value("CONFIRMED"));
    act(customer, id, "cancel", "{\"expectedStatus\": \"CONFIRMED\"}").andExpect(status().isOk());
  }

  @Test
  void acceptingAndDecliningAtOnceLetsExactlyOneThrough() throws Exception {
    var id = booking("REQUESTED", at(10));

    var codes = race(id, () -> code(act(pro, id, "accept")), () -> code(act(pro, id, "decline")));

    assertThat(codes).containsExactlyInAnyOrder(200, 409);
    assertThat(eventsFor(id)).hasSize(1);
  }

  @Test
  void anAnswerThatHoldsTheBookingBeatsExpiry() throws Exception {
    var start = at(10);
    var id = booking("REQUESTED", start);
    var answering = new CountDownLatch(1);
    var release = new CountDownLatch(1);
    probe.during = event -> pause(answering, release);

    try (var pool = Executors.newSingleThreadExecutor()) {
      var accepted = pool.submit(() -> code(act(pro, id, "accept")));
      assertThat(answering.await(30, TimeUnit.SECONDS)).isTrue();
      // The start arrives while the pro's answer is still being written.
      ThreadClock.NOW.set(start.plusSeconds(1));
      assertThat(service.expire(id)).isFalse();
      release.countDown();
      assertThat(accepted.get(30, TimeUnit.SECONDS)).isEqualTo(200);
      assertThat(service.expire(id)).isFalse();
    }
    assertThat(statusOf(id)).isEqualTo("CONFIRMED");
    assertThat(eventsFor(id)).singleElement().isInstanceOf(BookingConfirmed.class);
  }

  @Test
  void expiryThatHoldsTheBookingBeatsAnAnswer() throws Exception {
    var start = at(10);
    var id = booking("REQUESTED", start);
    var expiring = new CountDownLatch(1);
    var release = new CountDownLatch(1);
    probe.during = event -> pause(expiring, release);

    try (var pool = Executors.newFixedThreadPool(2)) {
      var expired =
          pool.submit(() -> {
            ThreadClock.NOW.set(start.plusSeconds(1));
            try {
              return service.expire(id);
            } finally {
              ThreadClock.NOW.remove();
            }
          });
      assertThat(expiring.await(30, TimeUnit.SECONDS)).isTrue();
      // Sent just before the start, so only the lock stands between the two.
      var accepted = pool.submit(() -> body(act(pro, id, "accept")));
      awaitWaiting(1);
      release.countDown();

      assertThat(expired.get(30, TimeUnit.SECONDS)).isTrue();
      var answer = accepted.get(30, TimeUnit.SECONDS);
      assertThat(JsonPath.<Integer>read(answer, "$.status")).isEqualTo(409);
      assertThat(JsonPath.<String>read(answer, "$.bookingStatus")).isEqualTo("EXPIRED");
    }
    assertThat(eventsFor(id)).singleElement().isInstanceOf(BookingExpired.class);
  }

  @Test
  void aTransitionGivesUpWithA503WhenTheBookingStaysLocked() throws Exception {
    var id = booking("REQUESTED", at(10));
    try (var holder = dataSource.getConnection()) {
      holder.setAutoCommit(false);
      lock(holder, id);
      assertProblem(act(pro, id, "accept"), 503)
          .andExpect(jsonPath("$.detail").value(BookingService.BUSY_BOOKING));
      holder.rollback();
    }
    assertThat(probe.committed).isEmpty();
  }

  @Test
  void listsAreGrouped() throws Exception {
    var requestLater = booking("REQUESTED", at(12));
    var requestSooner = booking("REQUESTED", at(10));
    var upcoming = booking("CONFIRMED", at(14));
    var toComplete = booking("CONFIRMED", Instant.now().minus(3, ChronoUnit.HOURS));
    var cancelled = booking("CANCELLED", at(16));

    for (var account : List.of(customer, pro)) {
      assertThat(group(account, "OPEN"))
          .containsExactly(
              toComplete.toString(),
              requestSooner.toString(),
              requestLater.toString(),
              upcoming.toString());
      assertThat(group(account, "REQUESTED"))
          .containsExactly(requestSooner.toString(), requestLater.toString());
      assertThat(group(account, "UPCOMING")).containsExactly(upcoming.toString());
      assertThat(group(account, "TO_COMPLETE")).containsExactly(toComplete.toString());
      assertThat(group(account, "PAST")).containsExactly(cancelled.toString());
    }
    assertThat(group(TestAccounts.customer(mockMvc), "REQUESTED")).isEmpty();
    assertProblem(
        mockMvc.perform(
            get(BOOKINGS + "?group=NOPE").header(HttpHeaders.AUTHORIZATION, customer.bearer())),
        400);
  }

  @Test
  void openBookingsArePagedInOneDateOrderWithTheIdBreakingTies() throws Exception {
    var other = market.pro("Meena Das", "Licensed plumber", KOCHI);
    var service = market.fixed(other, PLUMBING, "Unblock a drain", 300, 60);
    var first = booking("CONFIRMED", Instant.now().minus(2, ChronoUnit.DAYS));
    var tiedOne = booking("REQUESTED", at(10));
    var tiedTwo =
        market.booking(
            customer.id(), other.id(), service, "CONFIRMED", at(10), at(10).plusSeconds(3600));
    var third = booking("CONFIRMED", at(12));
    var fourth = booking("REQUESTED", at(14));
    for (var over : List.of("DECLINED", "CANCELLED", "EXPIRED", "COMPLETED")) {
      booking(over, at(11));
    }
    // Postgres orders uuids by their bytes, which is the order of their text.
    var tied = java.util.stream.Stream.of(tiedOne, tiedTwo).map(UUID::toString).sorted().toList();
    var expected =
        List.of(first.toString(), tied.get(0), tied.get(1), third.toString(), fourth.toString());

    var seen = new ArrayList<String>();
    for (int page = 0; page < 3; page++) {
      var body =
          body(
              mockMvc
                  .perform(
                      get(BOOKINGS + "?group=OPEN&size=2&page=" + page)
                          .header(HttpHeaders.AUTHORIZATION, customer.bearer()))
                  .andExpect(status().isOk())
                  .andExpect(jsonPath("$.totalItems").value(5))
                  .andExpect(jsonPath("$.totalPages").value(3)));
      seen.addAll(JsonPath.read(body, "$.items[*].id"));
    }

    assertThat(seen).isEqualTo(expected);
    // The pro sees only their own side of it.
    assertThat(group(other, "OPEN")).containsExactly(tiedTwo.toString());
  }

  // --- phone numbers --------------------------------------------------------------------------

  @ParameterizedTest
  @EnumSource(BookingStatus.class)
  void eachSideSeesTheOthersNumberOnlyWhileTheBookingIsConfirmed(BookingStatus status)
      throws Exception {
    savePhone(customer, "Asha Rao", "+91 90000 11111");
    var id = booking(status.name(), at(10));

    var forCustomer = body(customer, id);
    var forPro = body(pro, id);

    if (status == BookingStatus.CONFIRMED) {
      assertThat(JsonPath.<String>read(forCustomer, "$.pro.phone")).isEqualTo("+91 98765 43210");
      assertThat(JsonPath.<String>read(forPro, "$.customer.phone")).isEqualTo("+91 90000 11111");
      // Only the other side's number, never one's own.
      assertNoPhone(forCustomer, "$.customer");
      assertNoPhone(forPro, "$.pro");
    } else {
      for (var body : List.of(forCustomer, forPro)) {
        assertNoPhone(body, "$.pro");
        assertNoPhone(body, "$.customer");
        assertThat(body).doesNotContain("90000 11111").doesNotContain("98765 43210");
      }
    }
  }

  @Test
  void aPassedJobThatIsStillConfirmedKeepsTheNumbers() throws Exception {
    var id = booking("CONFIRMED", Instant.now().minus(3, ChronoUnit.HOURS));

    assertThat(JsonPath.<String>read(body(customer, id), "$.pro.phone"))
        .isEqualTo("+91 98765 43210");
  }

  @Test
  void anUnfinishedJobStopsSharingNumbersAWeekAfterItsEnd() throws Exception {
    savePhone(customer, "Asha Rao", "+91 90000 11111");
    // Ends a week ago to the second, so the moved clock stays close to the real one.
    var end = Instant.now().truncatedTo(ChronoUnit.SECONDS).minus(7, ChronoUnit.DAYS);
    var id = booking("CONFIRMED", end.minus(1, ChronoUnit.HOURS));
    var lastDay = end.plus(7, ChronoUnit.DAYS);

    ThreadClock.NOW.set(lastDay.minusSeconds(1));
    assertThat(JsonPath.<String>read(body(customer, id), "$.pro.phone"))
        .isEqualTo("+91 98765 43210");
    assertThat(JsonPath.<String>read(body(pro, id), "$.customer.phone"))
        .isEqualTo("+91 90000 11111");

    ThreadClock.NOW.set(lastDay.plusSeconds(1));
    var forCustomer = body(customer, id);
    var forPro = body(pro, id);
    assertNoPhone(forCustomer, "$.pro");
    assertNoPhone(forPro, "$.customer");
    // Nothing completes it on its own.
    assertThat(JsonPath.<String>read(forPro, "$.status")).isEqualTo("CONFIRMED");
  }

  @Test
  void numbersAreReadLiveAndACustomerWithoutOneShowsNone() throws Exception {
    var id = booking("CONFIRMED", at(10));

    assertNoPhone(body(pro, id), "$.customer");

    savePhone(customer, "Asha Rao", "+91 90000 22222");
    savePhone(pro, "Ravi Kumar", "+91 90000 33333");

    assertThat(JsonPath.<String>read(body(pro, id), "$.customer.phone"))
        .isEqualTo("+91 90000 22222");
    assertThat(JsonPath.<String>read(body(customer, id), "$.pro.phone"))
        .isEqualTo("+91 90000 33333");
  }

  @Test
  void acceptingAnswersWithTheCustomersNumberAndCompletingTakesItAway() throws Exception {
    savePhone(customer, "Asha Rao", "+91 90000 11111");
    var id = booking("REQUESTED", at(10));

    act(pro, id, "accept")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.customer.phone").value("+91 90000 11111"));

    ThreadClock.NOW.set(at(12));
    var completed = body(act(pro, id, "complete").andExpect(status().isOk()));
    assertNoPhone(completed, "$.customer");
    assertNoPhone(completed, "$.pro");
  }

  @Test
  void listsNeverCarryANumber() throws Exception {
    savePhone(customer, "Asha Rao", "+91 90000 11111");
    booking("CONFIRMED", at(10));
    booking("CONFIRMED", Instant.now().minus(3, ChronoUnit.HOURS));
    booking("REQUESTED", at(12));

    for (var account : List.of(customer, pro)) {
      for (var query :
          List.of("", "?group=OPEN", "?group=UPCOMING", "?group=TO_COMPLETE", "?group=REQUESTED")) {
        var body =
            body(
                mockMvc
                    .perform(
                        get(BOOKINGS + query).header(HttpHeaders.AUTHORIZATION, account.bearer()))
                    .andExpect(status().isOk()));
        assertThat(JsonPath.<List<String>>read(body, "$.items[*].id")).isNotEmpty();
        assertThat(body).doesNotContain("\"phone\"");
      }
    }
  }

  @Test
  void nobodyElseGetsTheBookingOrItsNumbers() throws Exception {
    savePhone(customer, "Asha Rao", "+91 90000 11111");
    var id = booking("CONFIRMED", at(10));
    var strangers =
        List.of(
            TestAccounts.customer(mockMvc),
            market.pro("Meena Das", "Licensed plumber", KOCHI),
            TestAccounts.admin(mockMvc));

    for (var stranger : strangers) {
      var refused =
          mockMvc.perform(
              get(BOOKINGS + "/" + id).header(HttpHeaders.AUTHORIZATION, stranger.bearer()));
      assertNotFound(refused);
      assertThat(body(refused)).doesNotContain("90000 11111").doesNotContain("98765 43210");
    }
    mockMvc.perform(get(BOOKINGS + "/" + id)).andExpect(status().isUnauthorized());
  }

  // --- helpers --------------------------------------------------------------------------------

  private void savePhone(SignedIn account, String name, String phone) throws Exception {
    mockMvc
        .perform(
            put("/api/v1/me")
                .header(HttpHeaders.AUTHORIZATION, account.bearer())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"displayName\": \"%s\", \"phone\": \"%s\"}".formatted(name, phone)))
        .andExpect(status().isOk());
  }

  /** The key is not there at all: an unset value would still say a number could be. */
  private static void assertNoPhone(String body, String person) {
    assertThat(JsonPath.<Map<String, Object>>read(body, person)).doesNotContainKey("phone");
  }

  /** A one-hour booking between this test's customer and pro, straight into the table. */
  private UUID booking(String status, Instant start) {
    return market.booking(customer.id(), pro.id(), tap, status, start, start.plusSeconds(3600));
  }

  private Instant at(int hour) {
    return day.withHour(hour).toInstant();
  }

  private ResultActions act(SignedIn account, UUID id, String action) throws Exception {
    return mockMvc.perform(
        post(BOOKINGS + "/" + id + "/" + action)
            .header(HttpHeaders.AUTHORIZATION, account.bearer()));
  }

  private ResultActions act(SignedIn account, UUID id, String action, String body)
      throws Exception {
    return mockMvc.perform(
        post(BOOKINGS + "/" + id + "/" + action)
            .header(HttpHeaders.AUTHORIZATION, account.bearer())
            .contentType(MediaType.APPLICATION_JSON)
            .content(body));
  }

  private static int code(ResultActions actions) {
    return actions.andReturn().getResponse().getStatus();
  }

  private static String body(ResultActions actions) throws Exception {
    return actions.andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8);
  }

  private String body(SignedIn account, UUID id) throws Exception {
    return body(
        mockMvc
            .perform(get(BOOKINGS + "/" + id).header(HttpHeaders.AUTHORIZATION, account.bearer()))
            .andExpect(status().isOk()));
  }

  private List<String> actions(SignedIn account, UUID id) throws Exception {
    return JsonPath.read(body(account, id), "$.actions");
  }

  private List<String> group(SignedIn account, String group) throws Exception {
    return JsonPath.read(
        body(
            mockMvc
                .perform(
                    get(BOOKINGS + "?group=" + group)
                        .header(HttpHeaders.AUTHORIZATION, account.bearer()))
                .andExpect(status().isOk())),
        "$.items[*].id");
  }

  private List<String> offeredStarts() throws Exception {
    return JsonPath.read(
        body(
            mockMvc
                .perform(get("/api/v1/providers/" + pro.id() + "/slots?durationMinutes=60"))
                .andExpect(status().isOk())),
        "$.days[*].starts[*]");
  }

  private String statusOf(UUID id) {
    return jdbc.queryForObject("SELECT status FROM bookings WHERE id = ?", String.class, id);
  }

  private List<BookingEvent> eventsFor(UUID id) {
    return probe.committed.stream().filter(event -> event.bookingId().equals(id)).toList();
  }

  private void assertOneEvent(Class<? extends BookingEvent> type, UUID id, BookingParty actor) {
    assertThat(eventsFor(id))
        .singleElement()
        .isInstanceOf(type)
        .satisfies(event -> {
          assertThat(event.customerId()).isEqualTo(customer.id());
          assertThat(event.providerId()).isEqualTo(pro.id());
          assertThat(event.actor()).contains(actor);
        });
  }

  /**
   * Runs both calls at once. Another transaction holds the booking's row until both are waiting for
   * it, so they really do contend.
   */
  private List<Integer> race(UUID id, Callable<Integer> first, Callable<Integer> second)
      throws Exception {
    try (var pool = Executors.newFixedThreadPool(2);
        var gate = dataSource.getConnection()) {
      gate.setAutoCommit(false);
      lock(gate, id);
      var one = pool.submit(first);
      var two = pool.submit(second);
      awaitWaiting(2);
      gate.commit();
      return List.of(one.get(30, TimeUnit.SECONDS), two.get(30, TimeUnit.SECONDS));
    }
  }

  private static void lock(java.sql.Connection connection, UUID id) throws Exception {
    try (var lock = connection.prepareStatement("SELECT 1 FROM bookings WHERE id = ? FOR UPDATE")) {
      lock.setObject(1, id);
      lock.executeQuery().close();
    }
  }

  private static void pause(CountDownLatch reached, CountDownLatch release) {
    reached.countDown();
    try {
      if (!release.await(30, TimeUnit.SECONDS)) {
        throw new AssertionError("Never released");
      }
    } catch (InterruptedException e) {
      throw new IllegalStateException(e);
    }
  }

  /** Waits until {@code count} database sessions are blocked on a lock. */
  private void awaitWaiting(int count) throws InterruptedException {
    var deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(30);
    while (true) {
      var waiting =
          jdbc.queryForObject(
              """
              SELECT count(*) FROM pg_stat_activity
              WHERE datname = current_database() AND wait_event_type = 'Lock'
              """,
              Integer.class);
      if (waiting != null && waiting >= count) {
        return;
      }
      if (System.nanoTime() > deadline) {
        throw new AssertionError("Only " + waiting + " of " + count + " requests are waiting");
      }
      Thread.sleep(20);
    }
  }

  private static ResultActions assertProblem(ResultActions actions, int status) throws Exception {
    return actions
        .andExpect(status().is(status))
        .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON))
        .andExpect(jsonPath("$.status").value(status))
        .andExpect(jsonPath("$.detail").isNotEmpty());
  }

  private static void assertNotFound(ResultActions actions) throws Exception {
    assertProblem(actions, 404)
        .andExpect(jsonPath("$.detail").value(BookingService.NOT_FOUND))
        .andExpect(jsonPath("$.bookingStatus").doesNotExist());
  }
}
