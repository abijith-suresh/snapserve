package com.snapserve.admin;

import static com.snapserve.support.TestMarketplace.KOCHI;
import static com.snapserve.support.TestMarketplace.PLUMBING;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.snapserve.support.PostgresTestConfig;
import com.snapserve.support.TestAccounts;
import com.snapserve.support.TestAccounts.SignedIn;
import com.snapserve.support.TestMarketplace;
import jakarta.servlet.http.Cookie;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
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
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/** Suspending and reinstating accounts: sessions, discovery, bookings and the races with both. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(PostgresTestConfig.class)
class AdminSuspensionIntegrationTest {

  private static final String ACCOUNTS = "/api/v1/admin/accounts";

  @Autowired MockMvc mockMvc;
  @Autowired JdbcTemplate jdbc;
  @Autowired DataSource dataSource;

  TestMarketplace market;
  AdminApi admin;
  SignedIn pro;
  SignedIn customer;
  UUID tap;
  ZonedDateTime day;

  @BeforeEach
  void setUp() throws Exception {
    market = new TestMarketplace(mockMvc, jdbc);
    admin = new AdminApi(mockMvc, TestAccounts.admin(mockMvc));
    pro = market.pro("Ravi Kumar", "Licensed plumber", KOCHI);
    tap = market.fixed(pro, PLUMBING, "Fix a leaking tap", 499, 60);
    market.hours(
        pro,
        "["
            + "1,2,3,4,5,6,7"
                .replaceAll(
                    "(\\d)", "{\"dayOfWeek\": $1, \"start\": \"09:00\", \"end\": \"18:00\"}")
            + "]");
    customer = TestAccounts.customer(mockMvc);
    day = ZonedDateTime.now(ZoneId.of("Asia/Kolkata")).plusDays(5).truncatedTo(ChronoUnit.DAYS);
  }

  @Test
  void aSuspendedCustomerCannotLogInRefreshOrBookAndReinstatingRestoresThem() throws Exception {
    var email = emailOf(customer);
    var refresh = login(email).getCookie("snapserve_refresh");

    suspend(customer);

    assertThat(liveSessions(customer)).isZero();
    assertThat(login(email).getStatus()).isEqualTo(403);
    assertThat(refresh(refresh)).isEqualTo(401);
    assertThat(book(customer, 10)).isEqualTo(403);
    // An access token from before the suspension can't be traded for a fresh session.
    assertThat(changePassword(customer)).isEqualTo(403);

    var suspendedAt = suspendedAt(customer);
    suspend(customer);
    assertThat(suspendedAt(customer)).isEqualTo(suspendedAt);

    reinstate(customer);
    reinstate(customer);
    assertThat(login(email).getStatus()).isEqualTo(200);
    // Ended sessions stay ended.
    assertThat(refresh(refresh)).isEqualTo(401);
    assertThat(book(customer, 10)).isEqualTo(201);
  }

  @Test
  void aSuspendedProIsHiddenAndUnbookableAndTheirBookingsAreKept() throws Exception {
    assertThat(book(customer, 10)).isEqualTo(201);
    var bookingId = bookingOf(customer);

    suspend(pro);

    assertThat(login(emailOf(pro)).getStatus()).isEqualTo(403);
    mockMvc.perform(get("/api/v1/providers/" + pro.id())).andExpect(status().isNotFound());
    mockMvc
        .perform(get("/api/v1/providers/" + pro.id() + "/reviews"))
        .andExpect(status().isNotFound());
    mockMvc
        .perform(get("/api/v1/providers/" + pro.id() + "/slots").param("durationMinutes", "60"))
        .andExpect(status().isNotFound());
    mockMvc
        .perform(get("/api/v1/providers").param("size", "48"))
        .andExpect(jsonPath("$.items[?(@.id == '" + pro.id() + "')]").isEmpty());
    assertThat(book(customer, 12)).isEqualTo(404);

    // The booking is untouched, and the customer can still act on it.
    mockMvc
        .perform(
            get("/api/v1/bookings/" + bookingId)
                .header(HttpHeaders.AUTHORIZATION, customer.bearer()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("REQUESTED"));

    reinstate(pro);
    mockMvc.perform(get("/api/v1/providers/" + pro.id())).andExpect(status().isOk());
    assertThat(book(customer, 12)).isEqualTo(201);
  }

  @Test
  void adminsCannotBeSuspendedAndUnknownAccountsAre404() throws Exception {
    admin
        .put_(ACCOUNTS + "/" + admin.account().id() + "/suspension")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.detail").value("Admins can’t be suspended"));
    assertThat(suspendedAt(admin.account())).isNull();
    admin.put_(ACCOUNTS + "/" + UUID.randomUUID() + "/suspension").andExpect(status().isNotFound());
    admin
        .delete_(ACCOUNTS + "/" + UUID.randomUUID() + "/suspension")
        .andExpect(status().isNotFound());
  }

  @Test
  void accountsAreSearchedByNameOrEmailAndFilteredByRoleAndStatus() throws Exception {
    var tag = "zq" + UUID.randomUUID().toString().substring(0, 8);
    var first = TestAccounts.pro(mockMvc, "Meera " + tag);
    var second = TestAccounts.customer(mockMvc);
    jdbc.update("UPDATE accounts SET email = ? WHERE id = ?", tag + "@example.com", second.id());
    suspend(first);

    var all = ACCOUNTS + "?q=" + tag.toUpperCase();
    admin
        .get_(all)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalItems").value(2))
        // Newest first.
        .andExpect(jsonPath("$.items[0].id").value(second.id().toString()))
        .andExpect(jsonPath("$.items[0].email").value(tag + "@example.com"))
        .andExpect(jsonPath("$.items[0].suspendedAt").doesNotExist())
        .andExpect(jsonPath("$.items[1].suspendedAt").isNotEmpty());
    admin
        .get_(all + "&role=PROVIDER")
        .andExpect(jsonPath("$.totalItems").value(1))
        .andExpect(jsonPath("$.items[0].id").value(first.id().toString()));
    admin
        .get_(all + "&status=SUSPENDED")
        .andExpect(jsonPath("$.totalItems").value(1))
        .andExpect(jsonPath("$.items[0].id").value(first.id().toString()));
    admin
        .get_(all + "&status=ACTIVE")
        .andExpect(jsonPath("$.totalItems").value(1))
        .andExpect(jsonPath("$.items[0].id").value(second.id().toString()));
    admin
        .get_(all + "&size=1&page=1")
        .andExpect(jsonPath("$.items[0].id").value(first.id().toString()))
        .andExpect(jsonPath("$.totalPages").value(2));
    // Wildcards are just characters.
    admin.get_(ACCOUNTS + "?q=%25" + tag).andExpect(jsonPath("$.totalItems").value(0));
    admin.get_(ACCOUNTS + "?q=" + "a".repeat(101)).andExpect(status().isBadRequest());
    admin.get_(ACCOUNTS + "?role=OWNER").andExpect(status().isBadRequest());
  }

  // --- races ----------------------------------------------------------------------------------
  // A SHARE lock on a table holds whichever request reaches its write to it first, mid
  // transaction and with its row locks, so the second request is started against it on purpose.

  @Test
  void aBookingInProgressFinishesBeforeTheProIsSuspended() throws Exception {
    var codes = race("bookings", () -> book(customer, 10), () -> suspendStatus(pro));

    assertThat(codes).containsExactly(201, 204);
    assertThat(book(customer, 12)).isEqualTo(404);
  }

  @Test
  void aBookingThatArrivesWhileTheProIsBeingSuspendedIsRefused() throws Exception {
    var codes = race("refresh_token_families", () -> suspendStatus(pro), () -> book(customer, 10));

    assertThat(codes).containsExactly(204, 404);
    assertThat(bookingsOf(pro)).isZero();
  }

  @Test
  void aBookingInProgressFinishesBeforeTheCustomerIsSuspended() throws Exception {
    var codes = race("bookings", () -> book(customer, 10), () -> suspendStatus(customer));

    assertThat(codes).containsExactly(201, 204);
  }

  @Test
  void aBookingThatArrivesWhileTheCustomerIsBeingSuspendedIsRefused() throws Exception {
    var codes =
        race("refresh_token_families", () -> suspendStatus(customer), () -> book(customer, 10));

    assertThat(codes).containsExactly(204, 403);
    assertThat(bookingsOf(pro)).isZero();
  }

  @Test
  void aLoginThatArrivesWhileTheAccountIsBeingSuspendedIsRefused() throws Exception {
    var email = emailOf(customer);

    var codes =
        race(
            "refresh_token_families",
            () -> suspendStatus(customer),
            () -> login(email).getStatus());

    assertThat(codes).containsExactly(204, 403);
    assertThat(liveSessions(customer)).isZero();
  }

  @Test
  void aPasswordChangeThatArrivesWhileTheAccountIsBeingSuspendedIsRefused() throws Exception {
    var codes =
        race(
            "refresh_token_families",
            () -> suspendStatus(customer),
            () -> changePassword(customer));

    assertThat(codes).containsExactly(204, 403);
    assertThat(liveSessions(customer)).isZero();
  }

  @Test
  void aPasswordChangeInProgressHasItsNewSessionRevokedByTheSuspension() throws Exception {
    var codes =
        race(
            "refresh_token_families",
            () -> changePassword(customer),
            () -> suspendStatus(customer));

    assertThat(codes).containsExactly(200, 204);
    assertThat(liveSessions(customer)).isZero();
  }

  private java.util.List<Integer> race(
      String table, Callable<Integer> first, Callable<Integer> second) throws Exception {
    // The gate closes (rolling back, so releasing its lock) before the pool waits for its tasks.
    try (var pool = Executors.newFixedThreadPool(2);
        var gate = dataSource.getConnection()) {
      gate.setAutoCommit(false);
      try (var lock = gate.createStatement()) {
        lock.execute("LOCK TABLE " + table + " IN SHARE MODE");
      }
      Future<Integer> one = pool.submit(first);
      awaitWaiting(1);
      Future<Integer> two = pool.submit(second);
      awaitWaiting(2);
      gate.commit();
      return java.util.List.of(one.get(30, TimeUnit.SECONDS), two.get(30, TimeUnit.SECONDS));
    }
  }

  private void awaitWaiting(int count) throws InterruptedException {
    var deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(4);
    while (true) {
      var waiting =
          jdbc.queryForObject(
              "SELECT count(*) FROM pg_stat_activity"
                  + " WHERE datname = current_database() AND wait_event_type = 'Lock'",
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

  // --- helpers --------------------------------------------------------------------------------

  private int suspendStatus(SignedIn account) throws Exception {
    return admin
        .put_(ACCOUNTS + "/" + account.id() + "/suspension")
        .andReturn()
        .getResponse()
        .getStatus();
  }

  private void suspend(SignedIn account) throws Exception {
    assertThat(suspendStatus(account)).isEqualTo(204);
  }

  private void reinstate(SignedIn account) throws Exception {
    admin.delete_(ACCOUNTS + "/" + account.id() + "/suspension").andExpect(status().isNoContent());
  }

  private MockHttpServletResponse login(String email) throws Exception {
    return mockMvc
        .perform(
            post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    "{\"email\": \"%s\", \"password\": \"%s\"}"
                        .formatted(email, TestAccounts.PASSWORD)))
        .andReturn()
        .getResponse();
  }

  private int changePassword(SignedIn account) throws Exception {
    return mockMvc
        .perform(
            post("/api/v1/me/password")
                .header(HttpHeaders.AUTHORIZATION, account.bearer())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"currentPassword": "%s", "newPassword": "a brand new passphrase"}
                    """
                        .formatted(TestAccounts.PASSWORD)))
        .andReturn()
        .getResponse()
        .getStatus();
  }

  private int refresh(Cookie cookie) throws Exception {
    return mockMvc
        .perform(post("/api/v1/auth/refresh").cookie(cookie))
        .andReturn()
        .getResponse()
        .getStatus();
  }

  private int book(SignedIn account, int hour) throws Exception {
    var body =
        """
        {"providerId": "%s", "offeringId": "%s", "start": "%s", "addressLine1": "4B Lake View",
         "citySlug": "kochi", "postalCode": "682001", "saveAddress": false,
         "expectedTerms": {"title": "Fix a leaking tap", "pricingType": "FIXED",
           "currency": "INR", "price": 499, "durationMinutes": 60}, "expectedPrice": 499}
        """
            .formatted(pro.id(), tap, day.withHour(hour).toInstant());
    return mockMvc
        .perform(
            post("/api/v1/bookings")
                .header(HttpHeaders.AUTHORIZATION, account.bearer())
                .contentType(MediaType.APPLICATION_JSON)
                .content(body))
        .andReturn()
        .getResponse()
        .getStatus();
  }

  private String bookingOf(SignedIn account) throws Exception {
    var json =
        mockMvc
            .perform(get("/api/v1/bookings").header(HttpHeaders.AUTHORIZATION, account.bearer()))
            .andReturn()
            .getResponse()
            .getContentAsString();
    return JsonPath.read(json, "$.items[0].id");
  }

  private int bookingsOf(SignedIn account) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM bookings WHERE provider_id = ?", Integer.class, account.id());
  }

  private String emailOf(SignedIn account) {
    return jdbc.queryForObject(
        "SELECT email FROM accounts WHERE id = ?", String.class, account.id());
  }

  private Object suspendedAt(SignedIn account) {
    return jdbc.queryForMap("SELECT suspended_at FROM accounts WHERE id = ?", account.id())
        .get("suspended_at");
  }

  private int liveSessions(SignedIn account) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM refresh_token_families WHERE account_id = ? AND revoked_at IS NULL",
        Integer.class,
        account.id());
  }
}
