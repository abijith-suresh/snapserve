package com.snapserve.demo;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.snapserve.account.AccountService;
import com.snapserve.booking.SlotFinder;
import com.snapserve.notification.Mailer;
import com.snapserve.provider.WorkingHoursService;
import com.snapserve.support.EmptyDatabaseConfig;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.stream.Stream;
import org.junit.jupiter.api.MethodOrderer;
import org.junit.jupiter.api.Order;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestMethodOrder;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * The demo marketplace, on a database of its own that the application seeds as it starts. The tests
 * that read what startup produced run first; the later ones empty the database and seed again.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles({"test", "demo"})
@Import(EmptyDatabaseConfig.class)
@ExtendWith(OutputCaptureExtension.class)
@TestMethodOrder(MethodOrderer.OrderAnnotation.class)
class DemoSeederIntegrationTest {

  @Autowired DemoSeeder seeder;
  @Autowired AccountService accounts;
  @Autowired WorkingHoursService workingHours;
  @Autowired JdbcTemplate jdbc;
  @Autowired MockMvc mockMvc;
  @MockitoSpyBean Mailer mailer;

  @Test
  @Order(1)
  void startupSeedsTheDemoAdminBesideTheOneFromAdminEmail() {
    assertThat(
            jdbc.queryForList(
                "SELECT email FROM accounts WHERE role = 'ADMIN' ORDER BY email", String.class))
        .containsExactly("admin@demo.snapserve.test", "admin@snapserve.test");
    assertThat(count("SELECT count(*) FROM accounts WHERE role = 'PROVIDER'")).isEqualTo(24);
    assertThat(count("SELECT count(*) FROM accounts WHERE role = 'CUSTOMER'")).isEqualTo(10);
  }

  @ParameterizedTest
  @Order(2)
  @CsvSource({
    "customer@demo.snapserve.test, CUSTOMER",
    "pro@demo.snapserve.test, PROVIDER",
    "admin@demo.snapserve.test, ADMIN"
  })
  void eachDemoLoginWorks(String email, String role) throws Exception {
    login(email, DemoData.PASSWORD)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.account.role").value(role));
  }

  @Test
  @Order(3)
  void theDemoCustomerAndProHaveSomethingInEveryGroup() {
    for (var account : List.of("customer_id", "provider_id")) {
      var email = account.equals("customer_id") ? DemoData.CUSTOMER_LOGIN : DemoData.PRO_LOGIN;
      var mine =
          "SELECT count(*) FROM bookings b JOIN accounts a ON a.id = b."
              + account
              + " WHERE a.email = '"
              + email
              + "' AND ";
      assertThat(count(mine + "status = 'REQUESTED' AND scheduled_start > now()")).isPositive();
      assertThat(count(mine + "status = 'CONFIRMED' AND scheduled_start > now()")).isPositive();
      assertThat(count(mine + "status = 'CONFIRMED' AND scheduled_end < now()")).isPositive();
      assertThat(count(mine + "status = 'COMPLETED'")).isPositive();
    }
    assertThat(
            count(
                "SELECT count(*) FROM bookings b JOIN accounts a ON a.id = b.customer_id"
                    + " LEFT JOIN reviews r ON r.booking_id = b.id"
                    + " WHERE a.email = 'customer@demo.snapserve.test' AND b.status = 'COMPLETED'"
                    + " AND r.id IS NULL"))
        .isPositive();
  }

  @Test
  @Order(4)
  void everyBookingStateAndReviewShapeIsPresent() {
    assertThat(
            jdbc.queryForList(
                "SELECT DISTINCT status || coalesce(' ' || cancelled_by, '') FROM bookings",
                String.class))
        .containsExactlyInAnyOrder(
            "REQUESTED",
            "CONFIRMED",
            "COMPLETED",
            "DECLINED",
            "CANCELLED CUSTOMER",
            "CANCELLED PROVIDER",
            "EXPIRED");
    assertThat(count("SELECT count(*) FROM bookings WHERE decline_note IS NOT NULL")).isPositive();
    assertThat(count("SELECT count(*) FROM review_replies")).isPositive();
    assertThat(count("SELECT count(*) FROM reviews WHERE hidden_at IS NOT NULL")).isOne();
    assertThat(count("SELECT count(DISTINCT rating) FROM reviews")).isEqualTo(5);
    assertThat(count("SELECT count(*) - count(DISTINCT comment) FROM reviews")).isZero();
  }

  @Test
  @Order(5)
  void noTwoBookingsOfOnePersonOverlap() {
    assertThat(
            count(
                "SELECT count(*) FROM bookings a JOIN bookings b ON a.id < b.id"
                    + " AND (a.provider_id = b.provider_id OR a.customer_id = b.customer_id)"
                    + " AND a.scheduled_start < b.scheduled_end"
                    + " AND b.scheduled_start < a.scheduled_end"))
        .isZero();
  }

  /** Each booking could really have been made: the slot rules, as of the moment it was asked. */
  @Test
  @Order(6)
  void everyBookingFitsTheProsHoursAndTheCitiesTheyServe() {
    var bookings =
        jdbc.queryForList(
            "SELECT provider_id, scheduled_start, duration_minutes, created_at FROM bookings");
    assertThat(bookings).hasSize(DemoData.JOBS.size());
    for (var booking : bookings) {
      var hours = workingHours.hours((UUID) booking.get("provider_id"));
      var start = instant(booking.get("scheduled_start"));
      var asked = instant(booking.get("created_at"));
      assertThat(
              SlotFinder.isFree(
                  hours,
                  List.of(),
                  workingHours.zone(),
                  asked,
                  start,
                  (Integer) booking.get("duration_minutes")))
          .as("booking at %s asked at %s", start, asked)
          .isTrue();
    }
    assertThat(
            count(
                "SELECT count(*) FROM bookings b WHERE NOT EXISTS (SELECT 1 FROM provider_cities pc"
                    + " JOIN cities c ON c.id = pc.city_id"
                    + " WHERE pc.provider_id = b.provider_id AND c.name = b.service_city)"))
        .isZero();
  }

  @Test
  @Order(7)
  void timestampsTellAConsistentStory() {
    // A request whose start has passed would be expired as soon as the app looked.
    assertThat(
            count(
                "SELECT count(*) FROM bookings"
                    + " WHERE status = 'REQUESTED' AND scheduled_start < now() + interval '1 day'"))
        .isZero();
    var responses =
        "coalesce(confirmed_at, declined_at, cancelled_at, expired_at, completed_at, created_at)";
    assertThat(
            count(
                "SELECT count(*) FROM bookings WHERE created_at > now() OR updated_at > now()"
                    + " OR created_at > "
                    + responses
                    + " OR confirmed_at >= scheduled_start OR declined_at >= scheduled_start"
                    + " OR cancelled_at >= scheduled_start OR confirmed_at > cancelled_at"
                    + " OR completed_at < scheduled_end OR expired_at < scheduled_start"))
        .isZero();
    assertThat(
            count(
                "SELECT count(*) FROM bookings b JOIN accounts c ON c.id = b.customer_id"
                    + " JOIN accounts p ON p.id = b.provider_id"
                    + " WHERE b.created_at < c.created_at OR b.created_at < p.created_at"))
        .isZero();
    assertThat(
            count(
                "SELECT count(*) FROM reviews r JOIN bookings b ON b.id = r.booking_id"
                    + " LEFT JOIN review_replies rr ON rr.review_id = r.id"
                    + " WHERE b.status <> 'COMPLETED' OR r.created_at < b.completed_at"
                    + " OR r.created_at > now() OR rr.created_at < r.created_at"
                    + " OR rr.created_at > now()"))
        .isZero();
  }

  @Test
  @Order(8)
  void searchListsEveryApprovedProExceptTheOneWithEverythingPaused() throws Exception {
    var json =
        mockMvc
            .perform(get("/api/v1/providers?size=48"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString(StandardCharsets.UTF_8);
    List<String> names = JsonPath.read(json, "$.items[*].displayName");
    assertThat(names)
        .hasSize(19)
        .contains("Ramesh Gowda", "Shabana Sheikh", "Prakash More")
        .doesNotContain(
            "Kiran Patil", "Fatima Sheikh", "Neha Kamat", "Dinesh Kulkarni", "Irfan Pasha");
    assertThat(JsonPath.<List<String>>read(json, "$.items[?(@.bookable == false)].displayName"))
        .containsExactly("Prakash More");
    assertThat(
            JsonPath.<List<Integer>>read(
                json, "$.items[?(@.displayName == 'Shabana Sheikh')].rating.count"))
        .containsExactly(0);
  }

  @Test
  @Order(8)
  void threeProsWaitForTheAdminOneWasSentBackAndTheDemoProIsApproved() {
    var emails =
        "SELECT split_part(a.email, '@', 1) FROM provider_profiles p"
            + " JOIN accounts a ON a.id = p.account_id WHERE ";
    assertThat(
            jdbc.queryForList(
                emails + "p.approved_at IS NULL AND p.sent_back_at IS NULL", String.class))
        .containsExactlyInAnyOrder("fatima.sheikh", "neha.kamat", "dinesh.kulkarni");
    assertThat(jdbc.queryForList(emails + "p.sent_back_reason IS NOT NULL", String.class))
        .containsExactly("irfan.pasha");
    assertThat(jdbc.queryForList(emails + "p.approved_at IS NOT NULL", String.class))
        .contains("pro");
  }

  @Test
  @Order(9)
  void theDemoCustomerSeesTheirBookingsThroughTheApi() throws Exception {
    var token =
        JsonPath.<String>read(
            login(DemoData.CUSTOMER_LOGIN, DemoData.PASSWORD)
                .andReturn()
                .getResponse()
                .getContentAsString(StandardCharsets.UTF_8),
            "$.accessToken");
    mockMvc
        .perform(
            get("/api/v1/bookings?size=50").header(HttpHeaders.AUTHORIZATION, "Bearer " + token))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalItems").isNumber())
        .andExpect(jsonPath("$.items[0].service.title").isNotEmpty());
  }

  @Test
  @Order(10)
  void seedingAgainChangesNothing() {
    jdbc.update(
        "UPDATE accounts SET display_name = 'Renamed' WHERE email = ?", DemoData.CUSTOMER_LOGIN);
    var before = snapshot();

    assertThat(seeder.seed()).isFalse();

    assertThat(snapshot()).isEqualTo(before);
  }

  @Test
  @Order(11)
  void twoInstancesStartingTogetherSeedOnce() {
    empty();
    var first = CompletableFuture.supplyAsync(seeder::seed);
    var second = CompletableFuture.supplyAsync(seeder::seed);

    assertThat(Stream.of(first.join(), second.join())).containsExactlyInAnyOrder(true, false);
    assertThat(count("SELECT count(*) FROM bookings")).isEqualTo(DemoData.JOBS.size());
  }

  @Test
  @Order(12)
  void aDatabaseWithARealAccountIsLeftAlone(CapturedOutput output) {
    empty();
    jdbc.update(
        "INSERT INTO accounts (email, password_hash, role, display_name)"
            + " VALUES ('real@example.com', 'x', 'CUSTOMER', 'Real Person')");

    assertThat(seeder.seed()).isFalse();

    assertThat(count("SELECT count(*) FROM accounts")).isOne();
    assertThat(output).contains("no demo data was added");
  }

  @Test
  @Order(13)
  void aFailureHalfWayLeavesNothingBehind() {
    empty();
    jdbc.update("UPDATE categories SET slug = 'renamed' WHERE slug = 'pest-control'");
    try {
      assertThatThrownBy(seeder::seed)
          .isInstanceOf(IllegalStateException.class)
          .hasMessageContaining("nothing was saved");
      assertThat(count("SELECT count(*) FROM accounts")).isZero();
    } finally {
      jdbc.update("UPDATE categories SET slug = 'pest-control' WHERE slug = 'renamed'");
    }
  }

  @Test
  @Order(14)
  void adminEmailSetToTheDemoAdminKeepsTheOperatorsPassword() throws Exception {
    empty();
    accounts.createFirstAdmin("Operator", DemoData.ADMIN_LOGIN, "operators-own-password");

    assertThat(seeder.seed()).isTrue();

    assertThat(count("SELECT count(*) FROM accounts WHERE role = 'ADMIN'")).isOne();
    login(DemoData.ADMIN_LOGIN, "operators-own-password").andExpect(status().isOk());
  }

  @Test
  @Order(15)
  void adminEmailSetToADemoCustomerFailsWithoutSeeding() {
    empty();
    accounts.createFirstAdmin("Operator", DemoData.CUSTOMER_LOGIN, "operators-own-password");

    assertThatThrownBy(seeder::seed)
        .isInstanceOf(IllegalStateException.class)
        .rootCause()
        .hasMessageContaining("accounts_email_lower_key");
    assertThat(count("SELECT count(*) FROM accounts")).isOne();
  }

  @Test
  @Order(16)
  void theDemoLoginsHaveNotificationsSomeUnreadAndNoMailIsSent() throws Exception {
    empty();
    clearInvocations(mailer);
    assertThat(seeder.seed()).isTrue();

    for (var email : List.of(DemoData.CUSTOMER_LOGIN, DemoData.PRO_LOGIN)) {
      var mine =
          " FROM notifications n JOIN accounts a ON a.id = n.recipient_id"
              + " JOIN bookings b ON b.id = n.booking_id WHERE a.email = '"
              + email
              + "'";
      assertThat(count("SELECT count(*)" + mine))
          .isBetween(DemoSeeder.UNREAD_NEWS + 1, DemoSeeder.NEWS);
      assertThat(count("SELECT count(*)" + mine + " AND n.read_at IS NULL"))
          .isEqualTo(DemoSeeder.UNREAD_NEWS);
      // Each agrees with where its booking stands, and none is dated in the future.
      assertThat(
              count(
                  "SELECT count(*)"
                      + mine
                      + " AND (n.type <> CASE WHEN n.type = 'REVIEW_POSTED' AND b.status ="
                      + " 'COMPLETED' THEN n.type ELSE 'BOOKING_' || b.status END"
                      + " OR n.created_at > now())"))
          .isZero();
    }
    assertThat(
            count(
                "SELECT count(*) FROM notifications n JOIN accounts a ON a.id = n.recipient_id"
                    + " WHERE n.type = 'REVIEW_POSTED' AND a.email = '"
                    + DemoData.PRO_LOGIN
                    + "'"))
        .isPositive();
    assertThat(
            count(
                "SELECT count(*) FROM notifications n JOIN accounts a ON a.id = n.recipient_id"
                    + " WHERE a.email NOT IN ('"
                    + DemoData.CUSTOMER_LOGIN
                    + "', '"
                    + DemoData.PRO_LOGIN
                    + "')"))
        .isZero();
    verify(mailer, never()).send(any());
  }

  private ResultActions login(String email, String password) throws Exception {
    return mockMvc.perform(
        post("/api/v1/auth/login")
            .contentType(MediaType.APPLICATION_JSON)
            .content(
                """
                {"email": "%s", "password": "%s"}
                """
                    .formatted(email, password)));
  }

  private void empty() {
    jdbc.execute("TRUNCATE accounts CASCADE");
  }

  private List<Integer> snapshot() {
    return Stream.of(
            "accounts",
            "service_offerings",
            "bookings",
            "reviews",
            "working_hours",
            "accounts WHERE display_name = 'Renamed'")
        .map(table -> count("SELECT count(*) FROM " + table))
        .toList();
  }

  private int count(String sql) {
    return jdbc.queryForObject(sql, Integer.class);
  }

  private static Instant instant(Object column) {
    return column instanceof OffsetDateTime time
        ? time.toInstant()
        : ((java.sql.Timestamp) column).toInstant();
  }
}
