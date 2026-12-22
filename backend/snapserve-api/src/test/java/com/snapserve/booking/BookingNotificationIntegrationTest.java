package com.snapserve.booking;

import static com.snapserve.support.TestMarketplace.KOCHI;
import static com.snapserve.support.TestMarketplace.PLUMBING;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.snapserve.support.PostgresTestConfig;
import com.snapserve.support.TestAccounts;
import com.snapserve.support.TestAccounts.SignedIn;
import com.snapserve.support.TestMail;
import com.snapserve.support.TestMarketplace;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/**
 * Every booking event, from the request that causes it to the in-app notification and the email
 * each recipient gets, and nothing for the person who acted.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import({PostgresTestConfig.class, TestMail.class})
class BookingNotificationIntegrationTest {

  private static final ZoneId ZONE = ZoneId.of("Asia/Kolkata");

  @Autowired MockMvc mockMvc;
  @Autowired JdbcTemplate jdbc;
  @Autowired BookingExpiryJob job;

  private TestMarketplace market;
  private SignedIn pro;
  private SignedIn customer;
  private UUID tap;
  private Instant soon;

  @BeforeEach
  void setUp() throws Exception {
    market = new TestMarketplace(mockMvc, jdbc);
    pro = market.pro("Ravi Kumar", "Licensed plumber", KOCHI);
    tap = market.fixed(pro, PLUMBING, "Fix a leaking tap", 499, 60);
    market.hours(
        pro,
        java.util.stream.IntStream.rangeClosed(1, 7)
            .mapToObj(d -> "{\"dayOfWeek\": " + d + ", \"start\": \"09:00\", \"end\": \"18:00\"}")
            .toList()
            .toString());
    customer = TestAccounts.customer(mockMvc);
    soon =
        ZonedDateTime.now(ZONE).plusDays(5).truncatedTo(ChronoUnit.DAYS).withHour(10).toInstant();
  }

  @Test
  void aRequestTellsThePro() throws Exception {
    mockMvc
        .perform(
            post("/api/v1/bookings")
                .header(HttpHeaders.AUTHORIZATION, customer.bearer())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"providerId": "%s", "offeringId": "%s", "start": "%s",
                     "addressLine1": "12 Marine Drive", "citySlug": "kochi", "postalCode": "682001",
                     "expectedPrice": 499,
                     "expectedTerms": {"title": "Fix a leaking tap", "pricingType": "FIXED",
                                       "currency": "INR", "price": 499, "durationMinutes": 60}}
                    """
                        .formatted(pro.id(), tap, soon)))
        .andExpect(status().isCreated());

    var booking =
        jdbc.queryForObject(
            "SELECT id FROM bookings WHERE customer_id = ?", UUID.class, customer.id());
    var news = assertTold(pro, "BOOKING_REQUESTED", "New request from Asha Rao", booking, "/pro");
    assertThat(news.body())
        .contains("Asha Rao asked for “Fix a leaking tap” on ")
        .contains("at 10:00 AM IST")
        .contains("Accept or decline");
    assertThat(news.subject()).isEqualTo("New booking request · SnapServe");
    assertNotTold(customer);
  }

  @Test
  void acceptingTellsTheCustomer() throws Exception {
    var booking = booking("REQUESTED", soon);

    act(pro, booking, "accept", null);

    var news =
        assertTold(customer, "BOOKING_CONFIRMED", "Ravi Kumar accepted your request", booking, "");
    assertThat(news.body()).contains("booked for “Job” on ");
    assertNotTold(pro);
  }

  @Test
  void decliningTellsTheCustomerWithTheNoteEscapedInTheEmail() throws Exception {
    var booking = booking("REQUESTED", soon);

    act(pro, booking, "decline", "{\"note\": \"Away <b>that</b> week\"}");

    var news =
        assertTold(customer, "BOOKING_DECLINED", "Ravi Kumar can’t take this one", booking, "");
    assertThat(news.body()).contains("Their note: “Away <b>that</b> week”");
    assertThat(news.html())
        .contains("Away &lt;b&gt;that&lt;/b&gt; week")
        .doesNotContain("<b>that</b>");
    assertNotTold(pro);
  }

  @Test
  void aCustomerCancellingTellsThePro() throws Exception {
    var booking = booking("CONFIRMED", soon);

    act(
        customer,
        booking,
        "cancel",
        "{\"reason\": \"Plans changed\", \"expectedStatus\": \"CONFIRMED\"}");

    var news = assertTold(pro, "BOOKING_CANCELLED", "Asha Rao cancelled", booking, "/pro");
    assertThat(news.body()).contains("Their reason: “Plans changed”").contains("free again");
    assertNotTold(customer);
  }

  @Test
  void aProCancellingTellsTheCustomer() throws Exception {
    var booking = booking("CONFIRMED", soon);

    act(
        pro,
        booking,
        "cancel",
        "{\"reason\": \"Van broke down\", \"expectedStatus\": \"CONFIRMED\"}");

    var news =
        assertTold(customer, "BOOKING_CANCELLED", "Ravi Kumar cancelled your booking", booking, "");
    assertThat(news.body()).contains("Their reason: “Van broke down”");
    assertNotTold(pro);
  }

  @Test
  void completingTellsTheCustomer() throws Exception {
    var start = Instant.now().minus(2, ChronoUnit.DAYS);
    var booking = booking("CONFIRMED", start);

    act(pro, booking, "complete", null);

    assertTold(customer, "BOOKING_COMPLETED", "Ravi Kumar marked your job complete", booking, "");
    assertNotTold(pro);
  }

  @Test
  void expiryTellsBothSides() throws Exception {
    var booking = booking("REQUESTED", Instant.now().minus(1, ChronoUnit.HOURS));

    job.expireDue();

    var theirs =
        assertTold(customer, "BOOKING_EXPIRED", "Your request to Ravi Kumar expired", booking, "");
    assertThat(theirs.body()).contains("find another pro");
    var pros =
        assertTold(pro, "BOOKING_EXPIRED", "A request from Asha Rao expired", booking, "/pro");
    assertThat(pros.body()).contains("before you answered");
  }

  private record News(String subject, String body, String html) {}

  /** One notification and one email for the recipient, both linking to their booking page. */
  private News assertTold(SignedIn who, String type, String title, UUID booking, String area)
      throws Exception {
    var address = address(who);
    var mail = TestMail.await(address, 1);
    var rows = notifications(who);
    assertThat(rows).hasSize(1);
    var row = rows.getFirst();
    assertThat(row)
        .containsEntry("type", type)
        .containsEntry("title", title)
        .containsEntry("booking_id", booking)
        .containsEntry("read_at", null);
    var link = "http://localhost:5173" + area + "/bookings/" + booking;
    assertThat(TestMail.part(mail, "text/plain")).contains(title).contains(link);
    var html = TestMail.part(mail, "text/html");
    assertThat(html).contains("href=\"" + link + "\"");
    assertThat(TestMail.to(address)).hasSize(1);
    return new News(mail.getSubject(), (String) row.get("body"), html);
  }

  /**
   * Only meaningful after {@link #assertTold}: news of one event is delivered in one run, the other
   * side first or not at all.
   */
  private void assertNotTold(SignedIn who) {
    assertThat(notifications(who)).isEmpty();
    assertThat(TestMail.to(address(who))).isEmpty();
  }

  private List<Map<String, Object>> notifications(SignedIn who) {
    return jdbc.queryForList("SELECT * FROM notifications WHERE recipient_id = ?", who.id());
  }

  private String address(SignedIn who) {
    return jdbc.queryForObject("SELECT email FROM accounts WHERE id = ?", String.class, who.id());
  }

  private UUID booking(String state, Instant start) {
    return market.booking(customer.id(), pro.id(), tap, state, start, start.plusSeconds(3600));
  }

  private void act(SignedIn who, UUID booking, String action, String body) throws Exception {
    var request =
        post("/api/v1/bookings/" + booking + "/" + action)
            .header(HttpHeaders.AUTHORIZATION, who.bearer());
    if (body != null) {
      request.contentType(MediaType.APPLICATION_JSON).content(body);
    }
    mockMvc.perform(request).andExpect(status().isOk());
  }
}
