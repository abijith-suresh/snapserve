package com.snapserve.booking;

import static com.snapserve.support.TestMarketplace.BENGALURU;
import static com.snapserve.support.TestMarketplace.CLEANING;
import static com.snapserve.support.TestMarketplace.KOCHI;
import static com.snapserve.support.TestMarketplace.PLUMBING;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.snapserve.support.PostgresTestConfig;
import com.snapserve.support.TestAccounts;
import com.snapserve.support.TestAccounts.SignedIn;
import com.snapserve.support.TestMarketplace;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/** Booking a slot over HTTP against a real Postgres: rules, snapshots, access and concurrency. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(PostgresTestConfig.class)
@RecordApplicationEvents
class BookingIntegrationTest {

  static final String BOOKINGS = "/api/v1/bookings";
  static final ZoneId ZONE = ZoneId.of("Asia/Kolkata");
  static final MediaType PROBLEM_JSON = MediaType.valueOf("application/problem+json");

  @Autowired MockMvc mockMvc;
  @Autowired JdbcTemplate jdbc;
  @Autowired DataSource dataSource;
  @Autowired ApplicationEvents events;

  TestMarketplace market;
  SignedIn pro;
  UUID tap;
  UUID clean;
  ZonedDateTime day;

  /** The terms each service showed when the customer's page loaded; requests send them back. */
  final Map<UUID, Seen> seen = new HashMap<>();

  @BeforeEach
  void setUp() throws Exception {
    market = new TestMarketplace(mockMvc, jdbc);
    pro = market.pro("Ravi Kumar", "Licensed plumber", KOCHI, BENGALURU);
    tap = market.fixed(pro, PLUMBING, "Fix a leaking tap", 499, 60);
    clean = market.hourly(pro, CLEANING, "Deep clean a kitchen", 350, 120);
    seen.put(tap, Seen.fixed(499, 60));
    seen.put(clean, Seen.hourly(350, 120));
    market.hours(pro, everyDay("09:00", "18:00"));
    // A day well inside the bookable window.
    day = ZonedDateTime.now(ZONE).plusDays(5).truncatedTo(ChronoUnit.DAYS);
  }

  @Test
  void aCustomerRequestsAFixedPriceSlotAndTheBookingKeepsACopyOfEverything() throws Exception {
    var customer = TestAccounts.customer(mockMvc);
    var ten = at(10, 0);

    var json =
        book(
                customer,
                body(tap, ten, null).replace("\"saveAddress\": false", "\"saveAddress\": true"))
            .andExpect(status().isCreated())
            .andExpect(header().string(HttpHeaders.LOCATION, containsString(BOOKINGS + "/")))
            .andExpect(jsonPath("$.status").value("REQUESTED"))
            .andExpect(jsonPath("$.scheduledStart").value(ten.toString()))
            .andExpect(jsonPath("$.scheduledEnd").value(ten.plusSeconds(3600).toString()))
            .andExpect(jsonPath("$.durationMinutes").value(60))
            .andExpect(jsonPath("$.timeZone").value("Asia/Kolkata"))
            .andExpect(jsonPath("$.service.offeringId").value(tap.toString()))
            .andExpect(jsonPath("$.service.title").value("Fix a leaking tap"))
            .andExpect(jsonPath("$.service.category.slug").value("plumbing"))
            .andExpect(jsonPath("$.service.category.name").value("Plumbing"))
            .andExpect(jsonPath("$.service.pricingType").value("FIXED"))
            .andExpect(jsonPath("$.service.unitPrice").value(499.0))
            .andExpect(jsonPath("$.price.amount").value(499.0))
            .andExpect(jsonPath("$.price.currency").value("INR"))
            .andExpect(jsonPath("$.price.estimate").value(false))
            .andExpect(jsonPath("$.address.line1").value("Flat 4B, Lake View Apartments"))
            .andExpect(jsonPath("$.address.line2").value("Near the metro"))
            .andExpect(jsonPath("$.address.city").value("Kochi"))
            .andExpect(jsonPath("$.address.postalCode").value("682001"))
            .andExpect(jsonPath("$.note").value("The tap is under the kitchen sink"))
            .andExpect(jsonPath("$.pro.id").value(pro.id().toString()))
            .andExpect(jsonPath("$.pro.displayName").value("Ravi Kumar"))
            .andExpect(jsonPath("$.customer.id").value(customer.id().toString()))
            .andExpect(jsonPath("$.customer.displayName").value("Asha Rao"))
            .andReturn()
            .getResponse();
    var id = JsonPath.read(json.getContentAsString(StandardCharsets.UTF_8), "$.id").toString();
    assertThat(json.getHeader(HttpHeaders.LOCATION)).endsWith(BOOKINGS + "/" + id);

    // Exactly one event, for exactly this booking.
    assertThat(events.stream(BookingRequested.class))
        .singleElement()
        .satisfies(event -> {
          assertThat(event.bookingId()).hasToString(id);
          assertThat(event.customerId()).isEqualTo(customer.id());
          assertThat(event.providerId()).isEqualTo(pro.id());
          assertThat(event.scheduledStart()).isEqualTo(ten);
        });

    // The customer sees it, with its status, alone and in their list.
    mockMvc
        .perform(get(BOOKINGS + "/" + id).header(HttpHeaders.AUTHORIZATION, customer.bearer()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("REQUESTED"));
    mockMvc
        .perform(get(BOOKINGS).header(HttpHeaders.AUTHORIZATION, customer.bearer()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalItems").value(1))
        .andExpect(jsonPath("$.items[0].id").value(id))
        .andExpect(jsonPath("$.items[0].status").value("REQUESTED"));

    // The address was saved for next time.
    mockMvc
        .perform(get("/api/v1/me/address").header(HttpHeaders.AUTHORIZATION, customer.bearer()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.line1").value("Flat 4B, Lake View Apartments"))
        .andExpect(jsonPath("$.city").value("Kochi"))
        .andExpect(jsonPath("$.postalCode").value("682001"));
  }

  @Test
  void aFixedPriceRaisedAfterThePageLoadedIsNotBookedSilently() throws Exception {
    var customer = TestAccounts.customer(mockMvc);
    // The customer's page shows ₹499; the pro then raises the price.
    edit(tap, "{\"price\": 800}");

    assertProblem(
            book(
                customer,
                body(tap, at(10, 0), null)
                    .replace("\"saveAddress\": false", "\"saveAddress\": true")),
            409)
        .andExpect(jsonPath("$.detail").value(BookingService.TERMS_CHANGED))
        .andExpect(jsonPath("$.revisedQuote.pricingType").value("FIXED"))
        .andExpect(jsonPath("$.revisedQuote.unitPrice").value(800.0))
        .andExpect(jsonPath("$.revisedQuote.durationMinutes").value(60))
        .andExpect(jsonPath("$.revisedQuote.bookedMinutes").value(60))
        .andExpect(jsonPath("$.revisedQuote.agreedPrice").value(800.0))
        .andExpect(jsonPath("$.revisedQuote.estimate").value(false));
    assertNothingHappened(customer);

    // Agreeing to the new price books it.
    seen.put(tap, Seen.fixed(800, 60));
    book(customer, body(tap, at(10, 0), null))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.price.amount").value(800.0));
  }

  @Test
  void aFixedLengthChangedAfterThePageLoadedIsRevisedAndTheSlotRecheckedOnAgreeing()
      throws Exception {
    var customer = TestAccounts.customer(mockMvc);
    edit(tap, "{\"durationMinutes\": 90}");

    // 17:00 fitted an hour before six; the revision is what the customer is asked about first.
    assertProblem(book(customer, body(tap, at(17, 0), null)), 409)
        .andExpect(jsonPath("$.detail").value(BookingService.TERMS_CHANGED))
        .andExpect(jsonPath("$.revisedQuote.durationMinutes").value(90))
        .andExpect(jsonPath("$.revisedQuote.bookedMinutes").value(90))
        .andExpect(jsonPath("$.revisedQuote.agreedPrice").value(499.0))
        .andExpect(jsonPath("$.fieldErrors").doesNotExist());
    assertNothingHappened(customer);

    // Having agreed, 90 minutes from 17:00 runs past six: the usual slot answer.
    seen.put(tap, Seen.fixed(499, 90));
    assertProblem(book(customer, body(tap, at(17, 0), null)), 409)
        .andExpect(jsonPath("$.fieldErrors.start").value(BookingService.NOT_OFFERED));
    book(customer, body(tap, at(10, 0), null))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.durationMinutes").value(90))
        .andExpect(jsonPath("$.scheduledEnd").value(at(11, 30).toString()));
  }

  @Test
  void anHourlyRateChangedAfterThePageLoadedIsRevisedForTheChosenLength() throws Exception {
    var customer = TestAccounts.customer(mockMvc);
    edit(clean, "{\"price\": 400}");

    assertProblem(book(customer, body(clean, at(9, 0), 180)), 409)
        .andExpect(jsonPath("$.revisedQuote.pricingType").value("HOURLY"))
        .andExpect(jsonPath("$.revisedQuote.unitPrice").value(400.0))
        .andExpect(jsonPath("$.revisedQuote.minimumDurationMinutes").value(120))
        .andExpect(jsonPath("$.revisedQuote.durationMinutes").value(nullValue()))
        .andExpect(jsonPath("$.revisedQuote.bookedMinutes").value(180))
        .andExpect(jsonPath("$.revisedQuote.agreedPrice").value(1200.0))
        .andExpect(jsonPath("$.revisedQuote.estimate").value(true));
    assertNothingHappened(customer);

    seen.put(clean, Seen.hourly(400, 120));
    book(customer, body(clean, at(9, 0), 180))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.price.amount").value(1200.0));
  }

  @Test
  void anHourlyMinimumRaisedPastTheChosenLengthIsRevisedToTheNewMinimum() throws Exception {
    var customer = TestAccounts.customer(mockMvc);
    edit(clean, "{\"minimumDurationMinutes\": 240}");

    assertProblem(book(customer, body(clean, at(9, 0), 180)), 409)
        .andExpect(jsonPath("$.revisedQuote.minimumDurationMinutes").value(240))
        .andExpect(jsonPath("$.revisedQuote.bookedMinutes").value(240))
        .andExpect(jsonPath("$.revisedQuote.agreedPrice").value(1400.0));
    // A length that still fits keeps its length; only the terms are new.
    assertProblem(book(customer, body(clean, at(9, 0), 300)), 409)
        .andExpect(jsonPath("$.revisedQuote.bookedMinutes").value(300))
        .andExpect(jsonPath("$.revisedQuote.agreedPrice").value(1750.0));
    assertNothingHappened(customer);

    seen.put(clean, Seen.hourly(350, 240));
    book(customer, body(clean, at(9, 0), 240))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.durationMinutes").value(240))
        .andExpect(jsonPath("$.price.amount").value(1400.0));
  }

  @Test
  void aRenamedServiceIsRevisedSoTheBookingKeepsTheTitleTheCustomerRead() throws Exception {
    var customer = TestAccounts.customer(mockMvc);
    // A description isn't part of the booking, so changing it gets in nobody's way.
    edit(tap, "{\"description\": \"Parts extra\"}");
    book(customer, body(tap, at(10, 0), null))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.price.amount").value(499.0));

    // The title is: the booking would keep a name the customer never read.
    edit(tap, "{\"title\": \"Fix any leaking tap\"}");
    assertProblem(book(customer, body(tap, at(12, 0), null)), 409)
        .andExpect(jsonPath("$.revisedQuote.title").value("Fix any leaking tap"))
        .andExpect(jsonPath("$.revisedQuote.agreedPrice").value(499.0));
    seen.put(tap, Seen.fixed(499, 60).titled("Fix any leaking tap"));
    book(customer, body(tap, at(12, 0), null))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.service.title").value("Fix any leaking tap"));
    // A price that doesn't add up to the terms is answered with the right one.
    assertProblem(
            book(
                TestAccounts.customer(mockMvc),
                body(tap, at(14, 0), null)
                    .replace("\"expectedPrice\": 499", "\"expectedPrice\": 450")),
            409)
        .andExpect(jsonPath("$.revisedQuote.agreedPrice").value(499.0));
  }

  @Test
  void anEditThatCommitsWhileTheRequestWaitsForTheProIsCaught() throws Exception {
    var customer = TestAccounts.customer(mockMvc);
    var body = body(tap, at(10, 0), null);
    try (var pool = Executors.newFixedThreadPool(2);
        var holder = dataSource.getConnection()) {
      holder.setAutoCommit(false);
      lockPro(holder);
      // The edit queues for the pro first, then the booking behind it.
      var edited = pool.submit(() -> editStatus(tap, "{\"price\": 800}"));
      awaitWaiting(1);
      var booked =
          pool.submit(() -> book(customer, body).andReturn().getResponse().getContentAsString());
      awaitWaiting(2);
      holder.rollback();

      assertThat(edited.get(30, TimeUnit.SECONDS)).isEqualTo(200);
      var answer = booked.get(30, TimeUnit.SECONDS);
      assertThat(JsonPath.<Integer>read(answer, "$.status")).isEqualTo(409);
      assertThat(JsonPath.<Double>read(answer, "$.revisedQuote.agreedPrice")).isEqualTo(800.0);
    }
    assertNothingHappened(customer);
  }

  @Test
  void anEditDuringABookingWaitsForItSoTheBookingKeepsTheTermsTheCustomerSaw() throws Exception {
    var customer = TestAccounts.customer(mockMvc);
    var body = body(tap, at(10, 0), null);
    try (var pool = Executors.newFixedThreadPool(2);
        var gate = dataSource.getConnection()) {
      gate.setAutoCommit(false);
      try (var lock = gate.createStatement()) {
        // The booking takes the pro's lock, checks the terms, then waits here to insert.
        lock.execute("LOCK TABLE bookings IN SHARE MODE");
      }
      var booked =
          pool.submit(() -> book(customer, body).andReturn().getResponse().getContentAsString());
      awaitWaiting(1);
      var edited = pool.submit(() -> editStatus(tap, "{\"price\": 800}"));
      awaitWaiting(2);
      assertThat(priceOf(tap)).isEqualByComparingTo("499");
      gate.rollback();

      var answer = booked.get(30, TimeUnit.SECONDS);
      assertThat(JsonPath.<String>read(answer, "$.status")).isEqualTo("REQUESTED");
      assertThat(JsonPath.<Double>read(answer, "$.price.amount")).isEqualTo(499.0);
      assertThat(edited.get(30, TimeUnit.SECONDS)).isEqualTo(200);
    }
    assertThat(priceOf(tap)).isEqualByComparingTo("800");
  }

  @Test
  void hourlyWorkIsBookedForTheChosenLengthAtTheRateTimesTheHours() throws Exception {
    var customer = TestAccounts.customer(mockMvc);
    var nine = at(9, 0);

    book(customer, body(clean, nine, 150))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.durationMinutes").value(150))
        .andExpect(jsonPath("$.scheduledEnd").value(nine.plusSeconds(150 * 60).toString()))
        .andExpect(jsonPath("$.service.pricingType").value("HOURLY"))
        .andExpect(jsonPath("$.service.unitPrice").value(350.0))
        .andExpect(jsonPath("$.price.amount").value(875.0))
        .andExpect(jsonPath("$.price.estimate").value(true));

    assertProblem(book(customer, body(clean, at(14, 0), 90)), 400)
        .andExpect(
            jsonPath("$.fieldErrors.durationMinutes")
                .value("Book at least 2 hours for this service"));
    assertProblem(book(customer, body(clean, at(14, 0), null)), 400)
        .andExpect(jsonPath("$.fieldErrors.durationMinutes").value(Quote.HOURS_REQUIRED));
    assertProblem(book(customer, body(tap, at(14, 0), 90)), 400)
        .andExpect(jsonPath("$.fieldErrors.durationMinutes").value(Quote.FIXED_LENGTH));
  }

  @Test
  void aSlotThatIsNoLongerFreeIsAConflictAndDropsOutOfTheSlotList() throws Exception {
    var first = TestAccounts.customer(mockMvc);
    var second = TestAccounts.customer(mockMvc);
    var ten = at(10, 0);
    book(first, body(tap, ten, null)).andExpect(status().isCreated());

    assertProblem(book(second, body(tap, ten, null)), 409)
        .andExpect(jsonPath("$.detail").value(BookingService.TAKEN))
        .andExpect(jsonPath("$.fieldErrors.start").value(BookingService.TAKEN));
    // Overlapping without sharing the start: 10:30 for an hour runs into 10:00-11:00.
    assertProblem(book(second, body(tap, at(10, 30), null)), 409)
        .andExpect(jsonPath("$.fieldErrors.start").value(BookingService.TAKEN));
    // Hourly work running into it is refused too, and the next free start is fine.
    assertProblem(book(second, body(clean, at(8, 0).plusSeconds(3600), 120)), 409);
    book(second, body(tap, at(11, 0), null)).andExpect(status().isCreated());

    var slots =
        mockMvc
            .perform(get("/api/v1/providers/" + pro.id() + "/slots?durationMinutes=60"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString(StandardCharsets.UTF_8);
    List<String> starts = JsonPath.read(slots, "$.days[*].starts[*]");
    assertThat(starts).doesNotContain(ten.toString(), at(11, 0).toString());
  }

  @Test
  void onlyOfferedStartsCanBeBooked() throws Exception {
    var customer = TestAccounts.customer(mockMvc);

    // Outside working hours, ending after them, off the half hour, in the past, and too soon.
    for (var start :
        List.of(
            at(7, 0),
            at(17, 30),
            at(10, 15),
            Instant.now().minus(1, ChronoUnit.DAYS).truncatedTo(ChronoUnit.HOURS),
            Instant.now().plus(1, ChronoUnit.HOURS).truncatedTo(ChronoUnit.HOURS))) {
      assertProblem(book(customer, body(tap, start, null)), 409)
          .andExpect(jsonPath("$.fieldErrors.start").value(BookingService.NOT_OFFERED));
    }
    // Hourly work that would run past six.
    assertProblem(book(customer, body(clean, at(16, 30), 120)), 409)
        .andExpect(jsonPath("$.fieldErrors.start").value(BookingService.NOT_OFFERED));
    assertThat(bookingsOf(pro.id())).isZero();
  }

  @Test
  void twoConcurrentRequestsForTheSameSlotLetExactlyOneThrough() throws Exception {
    var results = race(at(10, 0), at(10, 0));

    assertThat(results).containsExactlyInAnyOrder(201, 409);
    assertThat(bookingsOf(pro.id())).isEqualTo(1);
  }

  @Test
  void manyConcurrentRequestsForOverlappingSlotsLetExactlyOneThrough() throws Exception {
    // Different starts, so only the lock (not the unique start index) can keep them apart.
    var results = race(at(10, 0), at(10, 30), at(10, 0), at(10, 30), at(10, 0), at(10, 30));

    assertThat(results).filteredOn(code -> code == 201).hasSize(1);
    assertThat(results).filteredOn(code -> code == 409).hasSize(5);
    assertThat(bookingsOf(pro.id())).isEqualTo(1);
  }

  @Test
  void laterEditsToTheServiceOrTheCustomersProfileDontChangeTheBooking() throws Exception {
    var customer = TestAccounts.customer(mockMvc);
    var id = bookingId(book(customer, body(clean, at(9, 0), 180)).andExpect(status().isCreated()));

    // The pro renames and reprices the service, then pauses it.
    mockMvc
        .perform(
            patch("/api/v1/providers/me/offerings/" + clean)
                .header(HttpHeaders.AUTHORIZATION, pro.bearer())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"title": "Kitchen deep clean (new)", "price": 900, "categoryId": "%s"}
                    """
                        .formatted(PLUMBING)))
        .andExpect(status().isOk());
    market.pause(pro, clean);
    // The customer changes their name, and saves a new address with another booking.
    mockMvc
        .perform(
            put("/api/v1/me")
                .header(HttpHeaders.AUTHORIZATION, customer.bearer())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"displayName\": \"Asha Menon\", \"phone\": null}"))
        .andExpect(status().isOk());
    book(
            customer,
            body(tap, at(15, 0), null)
                .replace("Flat 4B, Lake View Apartments", "12 Marine Drive")
                .replace("\"saveAddress\": false", "\"saveAddress\": true"))
        .andExpect(status().isCreated());

    mockMvc
        .perform(get(BOOKINGS + "/" + id).header(HttpHeaders.AUTHORIZATION, customer.bearer()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.service.title").value("Deep clean a kitchen"))
        .andExpect(jsonPath("$.service.category.slug").value("cleaning"))
        .andExpect(jsonPath("$.service.unitPrice").value(350.0))
        .andExpect(jsonPath("$.price.amount").value(1050.0))
        .andExpect(jsonPath("$.durationMinutes").value(180))
        .andExpect(jsonPath("$.address.line1").value("Flat 4B, Lake View Apartments"));
    mockMvc
        .perform(get("/api/v1/me/address").header(HttpHeaders.AUTHORIZATION, customer.bearer()))
        .andExpect(jsonPath("$.line1").value("12 Marine Drive"));
  }

  @Test
  void onlyCustomersCanBookAndAProCannotBookThemselves() throws Exception {
    var body = body(tap, at(10, 0), null);

    assertProblem(
        mockMvc.perform(post(BOOKINGS).contentType(MediaType.APPLICATION_JSON).content(body)), 401);
    assertProblem(book(pro, body), 403);
    assertProblem(book(market.pro("Meera Nair", "Electrician", KOCHI), body), 403);
    assertProblem(book(TestAccounts.admin(mockMvc), body), 403);

    var suspended = TestAccounts.customer(mockMvc);
    market.suspend(suspended);
    assertProblem(book(suspended, body), 403);
    assertThat(bookingsOf(pro.id())).isZero();
  }

  @Test
  void onlyTheBookingsCustomerAndProCanSeeIt() throws Exception {
    var customer = TestAccounts.customer(mockMvc);
    var id = bookingId(book(customer, body(tap, at(10, 0), null)));

    mockMvc
        .perform(get(BOOKINGS + "/" + id).header(HttpHeaders.AUTHORIZATION, pro.bearer()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.customer.displayName").value("Asha Rao"));
    mockMvc
        .perform(get(BOOKINGS).header(HttpHeaders.AUTHORIZATION, pro.bearer()))
        .andExpect(jsonPath("$.totalItems").value(1));

    var stranger = TestAccounts.customer(mockMvc);
    assertProblem(
        mockMvc.perform(
            get(BOOKINGS + "/" + id).header(HttpHeaders.AUTHORIZATION, stranger.bearer())),
        404);
    mockMvc
        .perform(get(BOOKINGS).header(HttpHeaders.AUTHORIZATION, stranger.bearer()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalItems").value(0));
    assertProblem(mockMvc.perform(get(BOOKINGS + "/" + id)), 401);
    assertProblem(
        mockMvc.perform(
            get(BOOKINGS + "/" + UUID.randomUUID())
                .header(HttpHeaders.AUTHORIZATION, customer.bearer())),
        404);
    assertProblem(
        mockMvc.perform(
            get(BOOKINGS + "?size=51").header(HttpHeaders.AUTHORIZATION, customer.bearer())),
        400);
  }

  @Test
  void theProMustBeListedTakingBookingsAndOfferingTheServiceInTheCity() throws Exception {
    var customer = TestAccounts.customer(mockMvc);
    var ten = at(10, 0);

    assertProblem(
        book(
            customer,
            body(tap, ten, null).replace(pro.id().toString(), UUID.randomUUID().toString())),
        404);
    assertProblem(book(customer, body(UUID.randomUUID(), ten, null)), 404);
    var other = market.pro("Meera Nair", "Electrician", KOCHI);
    var otherJob = market.fixed(other, PLUMBING, "Fix a switch", 299, 30);
    assertProblem(book(customer, body(otherJob, ten, null)), 404)
        .andExpect(jsonPath("$.detail").value(BookingService.NO_SERVICE));

    // Mumbai is a real city, just not one this pro works in.
    assertProblem(book(customer, body(tap, ten, null).replace("\"kochi\"", "\"mumbai\"")), 400)
        .andExpect(jsonPath("$.fieldErrors.citySlug").value(BookingService.OTHER_CITY));
    assertProblem(book(customer, body(tap, ten, null).replace("\"kochi\"", "\"atlantis\"")), 400)
        .andExpect(jsonPath("$.fieldErrors.citySlug").value(BookingService.OTHER_CITY));
    // The booking keeps the city's name as it is now.
    book(customer, body(tap, at(12, 0), null).replace("\"kochi\"", "\"bengaluru\""))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.address.city").value("Bengaluru"));

    market.pause(pro, tap);
    assertProblem(book(customer, body(tap, ten, null)), 409)
        .andExpect(jsonPath("$.fieldErrors.offeringId").value(BookingService.SERVICE_PAUSED));

    market.hours(pro, "[]");
    assertProblem(book(customer, body(clean, ten, 120)), 409)
        .andExpect(jsonPath("$.detail").value(BookingService.NOT_TAKING));

    market.hours(pro, everyDay("09:00", "18:00"));
    market.suspend(pro);
    assertProblem(book(customer, body(clean, ten, 120)), 404);
  }

  @Test
  void aProWhoIsNotApprovedCannotBeBooked() throws Exception {
    var customer = TestAccounts.customer(mockMvc);
    market.underReview(pro);

    assertProblem(book(customer, body(tap, at(10, 0), null)), 404)
        .andExpect(jsonPath("$.detail").value(BookingService.NO_PRO));
    assertThat(bookingsOf(pro.id())).isZero();
  }

  /**
   * The approval is read under the pro's lock: a request that arrives while an admin's decision is
   * being written waits for it, and is judged by the outcome.
   */
  @Test
  void aRequestThatWaitsForAnApprovalInProgressGoesThrough() throws Exception {
    var customer = TestAccounts.customer(mockMvc);
    var request = body(tap, at(10, 0), null);
    market.underReview(pro);

    try (var pool = Executors.newSingleThreadExecutor();
        var admin = dataSource.getConnection()) {
      admin.setAutoCommit(false);
      lockPro(admin);
      try (var approve =
          admin.prepareStatement(
              "UPDATE provider_profiles SET approved_at = now() WHERE account_id = ?")) {
        approve.setObject(1, pro.id());
        approve.executeUpdate();
      }
      var status = pool.submit(() -> book(customer, request).andReturn().getResponse().getStatus());
      awaitWaiting(1);
      admin.commit();

      assertThat(status.get(30, TimeUnit.SECONDS)).isEqualTo(201);
    }
  }

  @Test
  void requestsAreValidatedFieldByField() throws Exception {
    var customer = TestAccounts.customer(mockMvc);

    assertProblem(
            book(
                customer,
                """
                {"addressLine1": " ", "citySlug": "", "postalCode": "12345", "note": "%s"}
                """
                    .formatted("x".repeat(1001))),
            400)
        .andExpect(jsonPath("$.fieldErrors.providerId").value("Choose a pro"))
        .andExpect(jsonPath("$.fieldErrors.offeringId").value("Choose a service"))
        .andExpect(jsonPath("$.fieldErrors.start").value("Choose a time"))
        .andExpect(
            jsonPath("$.fieldErrors.addressLine1").value("Enter the house or flat and street"))
        .andExpect(jsonPath("$.fieldErrors.citySlug").value("Choose a city"))
        .andExpect(jsonPath("$.fieldErrors.postalCode").value("Enter a 6-digit PIN code"))
        .andExpect(jsonPath("$.fieldErrors.note").value("Use at most 1000 characters"));
  }

  @Test
  void onlyCustomersHaveASavedAddress() throws Exception {
    var customer = TestAccounts.customer(mockMvc);
    mockMvc
        .perform(get("/api/v1/me/address").header(HttpHeaders.AUTHORIZATION, customer.bearer()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.line1").value(nullValue()));
    assertProblem(
        mockMvc.perform(get("/api/v1/me/address").header(HttpHeaders.AUTHORIZATION, pro.bearer())),
        403);
    assertProblem(mockMvc.perform(get("/api/v1/me/address")), 401);
  }

  @Test
  void aCustomerMayHaveTwoRequestsWaitingWithOneProAndTenInAll() throws Exception {
    var customer = TestAccounts.customer(mockMvc);
    // Answered bookings don't count: only requests still waiting for the pro.
    market.booking(customer.id(), pro.id(), tap, "CONFIRMED", at(9, 0), at(10, 0));
    market.booking(customer.id(), pro.id(), tap, "CANCELLED", at(9, 0), at(10, 0));

    book(customer, body(tap, at(10, 0), null)).andExpect(status().isCreated());
    book(customer, body(tap, at(12, 0), null)).andExpect(status().isCreated());
    assertProblem(book(customer, body(tap, at(14, 0), null)), 409)
        .andExpect(jsonPath("$.detail").value(BookingService.TOO_MANY_WITH_PRO))
        .andExpect(jsonPath("$.fieldErrors").doesNotExist());

    // Eight more with other pros make ten in all; then no pro can be asked.
    var busy = TestAccounts.customer(mockMvc);
    var other = market.pro("Meera Nair", "Electrician", KOCHI);
    var otherJob = market.fixed(other, PLUMBING, "Fix a switch", 299, 30);
    for (int i = 0; i < BookingService.MAX_OPEN; i++) {
      market.booking(
          busy.id(), other.id(), otherJob, "REQUESTED", at(9, 0).plusSeconds(i * 1800L), at(18, 0));
    }
    assertProblem(book(busy, body(tap, at(10, 0), null)), 409)
        .andExpect(jsonPath("$.detail").value(BookingService.TOO_MANY));
    assertThat(bookingsOf(pro.id())).isEqualTo(4);
  }

  @Test
  void aRequestGivesUpWithA503WhenTheProStaysLocked() throws Exception {
    var customer = TestAccounts.customer(mockMvc);
    try (var holder = dataSource.getConnection()) {
      holder.setAutoCommit(false);
      lockPro(holder);
      var started = System.nanoTime();
      assertProblem(book(customer, body(tap, at(10, 0), null)), 503)
          .andExpect(jsonPath("$.detail").value(BookingService.BUSY));
      assertThat(System.nanoTime() - started).isGreaterThan(TimeUnit.SECONDS.toNanos(4));
      holder.rollback();
    }
    // Once the pro is free again, the same request goes through.
    book(customer, body(tap, at(10, 0), null)).andExpect(status().isCreated());
  }

  @Test
  void theDatabaseRefusesTwoLiveBookingsWithTheSameStartEvenWithoutTheLock() throws Exception {
    var start = at(10, 0);
    var end = start.plusSeconds(3600);
    market.booking(market.customer(), pro.id(), tap, "REQUESTED", start, end);
    // A cancelled one never holds time, so it may share the start.
    market.booking(market.customer(), pro.id(), tap, "CANCELLED", start, end);

    assertThatThrownBy(
            () -> market.booking(market.customer(), pro.id(), tap, "CONFIRMED", start, end))
        .isInstanceOf(DataIntegrityViolationException.class)
        .hasMessageContaining("bookings_provider_active_start_key");
  }

  // --- helpers --------------------------------------------------------------------------------

  /**
   * Sends every start at once, each from a different customer; returns the status codes.
   *
   * <p>To make the race real rather than lucky, a separate transaction holds a SHARE lock on the
   * bookings table: requests can still read bookings but every insert waits. Without the pro lock,
   * all requests would check the slot, find it free and queue up at the insert, and more than one
   * would get through once the gate opens. With it, one request waits at the insert while holding
   * the pro, and the rest wait for the pro. The gate opens once every request is waiting.
   */
  private List<Integer> race(Instant... starts) throws Exception {
    var customers = new ArrayList<SignedIn>();
    for (var ignored : starts) {
      customers.add(TestAccounts.customer(mockMvc));
    }
    // The gate closes (rolling back, so releasing its lock) before the pool waits for its tasks.
    try (var pool = Executors.newFixedThreadPool(starts.length);
        var gate = dataSource.getConnection()) {
      gate.setAutoCommit(false);
      try (var lock = gate.createStatement()) {
        lock.execute("LOCK TABLE bookings IN SHARE MODE");
      }
      var futures = new ArrayList<Future<Integer>>();
      for (int i = 0; i < starts.length; i++) {
        var customer = customers.get(i);
        var body = body(tap, starts[i], null);
        Callable<Integer> call = () -> book(customer, body).andReturn().getResponse().getStatus();
        futures.add(pool.submit(call));
      }
      awaitWaiting(starts.length);
      gate.commit();
      var codes = new ArrayList<Integer>();
      for (var future : futures) {
        codes.add(future.get(30, TimeUnit.SECONDS));
      }
      return codes;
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

  private ResultActions book(SignedIn account, String body) throws Exception {
    return mockMvc.perform(
        post(BOOKINGS)
            .header(HttpHeaders.AUTHORIZATION, account.bearer())
            .contentType(MediaType.APPLICATION_JSON)
            .content(body));
  }

  /** A request for the service as {@link #seen} says the customer saw it. */
  private String body(UUID offeringId, Instant start, Integer minutes) {
    var terms = seen.getOrDefault(offeringId, Seen.fixed(499, 60));
    return """
    {"providerId": "%s", "offeringId": "%s", "start": "%s", "durationMinutes": %s,
     "addressLine1": "Flat 4B, Lake View Apartments", "addressLine2": "Near the metro",
     "citySlug": "kochi", "postalCode": "682001", "note": "The tap is under the kitchen sink",
     "saveAddress": false, %s}
    """
        .formatted(
            pro.id(), offeringId, start, minutes == null ? "null" : minutes, terms.json(minutes));
  }

  /** A service's terms as a customer's page showed them. */
  record Seen(String title, String pricingType, int price, Integer duration, Integer minimum) {
    /** The tap job's terms: the only fixed service the pro starts with. */
    static Seen fixed(int price, int minutes) {
      return new Seen("Fix a leaking tap", "FIXED", price, minutes, null);
    }

    /** The kitchen clean's terms: the only hourly service the pro starts with. */
    static Seen hourly(int rate, int minimum) {
      return new Seen("Deep clean a kitchen", "HOURLY", rate, null, minimum);
    }

    Seen titled(String newTitle) {
      return new Seen(newTitle, pricingType, price, duration, minimum);
    }

    /** The expected terms and the price the page showed for the chosen length. */
    String json(Integer chosen) {
      var agreed =
          duration != null
              ? BigDecimal.valueOf(price)
              : BigDecimal.valueOf((long) price * (chosen == null ? minimum : chosen))
                  .divide(BigDecimal.valueOf(60), 2, RoundingMode.HALF_UP);
      return """
      "expectedTerms": {"title": "%s", "pricingType": "%s", "currency": "INR", "price": %d,
        "durationMinutes": %s, "minimumDurationMinutes": %s},
      "expectedPrice": %s\
      """
          .formatted(title, pricingType, price, duration, minimum, agreed.toPlainString());
    }
  }

  private int editStatus(UUID offeringId, String changes) throws Exception {
    return mockMvc
        .perform(
            patch("/api/v1/providers/me/offerings/" + offeringId)
                .header(HttpHeaders.AUTHORIZATION, pro.bearer())
                .contentType(MediaType.APPLICATION_JSON)
                .content(changes))
        .andReturn()
        .getResponse()
        .getStatus();
  }

  private void lockPro(java.sql.Connection connection) throws Exception {
    try (var lock =
        connection.prepareStatement(
            "SELECT 1 FROM provider_profiles WHERE account_id = ? FOR UPDATE")) {
      lock.setObject(1, pro.id());
      lock.executeQuery().close();
    }
  }

  private BigDecimal priceOf(UUID offeringId) {
    return jdbc.queryForObject(
        "SELECT price FROM service_offerings WHERE id = ?", BigDecimal.class, offeringId);
  }

  private void edit(UUID offeringId, String changes) throws Exception {
    mockMvc
        .perform(
            patch("/api/v1/providers/me/offerings/" + offeringId)
                .header(HttpHeaders.AUTHORIZATION, pro.bearer())
                .contentType(MediaType.APPLICATION_JSON)
                .content(changes))
        .andExpect(status().isOk());
  }

  /** No booking, no event and no saved address: the refused request left no trace. */
  private void assertNothingHappened(SignedIn customer) throws Exception {
    assertThat(bookingsOf(pro.id())).isZero();
    assertThat(events.stream(BookingRequested.class)).isEmpty();
    mockMvc
        .perform(get("/api/v1/me/address").header(HttpHeaders.AUTHORIZATION, customer.bearer()))
        .andExpect(jsonPath("$.line1").value(nullValue()));
  }

  private Instant at(int hour, int minute) {
    return day.withHour(hour).withMinute(minute).toInstant();
  }

  private int bookingsOf(UUID providerId) {
    var count =
        jdbc.queryForObject(
            "SELECT count(*) FROM bookings WHERE provider_id = ?", Integer.class, providerId);
    return count == null ? 0 : count;
  }

  private static String bookingId(ResultActions actions) throws Exception {
    return JsonPath.read(
        actions.andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8), "$.id");
  }

  private static String everyDay(String start, String end) {
    var ranges = new ArrayList<String>();
    for (int day = 1; day <= 7; day++) {
      ranges.add(
          "{\"dayOfWeek\": %d, \"start\": \"%s\", \"end\": \"%s\"}".formatted(day, start, end));
    }
    return "[" + String.join(", ", ranges) + "]";
  }

  private static ResultActions assertProblem(ResultActions actions, int status) throws Exception {
    return actions
        .andExpect(status().is(status))
        .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON))
        .andExpect(jsonPath("$.status").value(status))
        .andExpect(jsonPath("$.detail").isNotEmpty());
  }
}
