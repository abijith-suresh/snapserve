package com.snapserve.notification;

import static com.snapserve.support.TestMarketplace.KOCHI;
import static com.snapserve.support.TestMarketplace.PLUMBING;
import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.doThrow;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.snapserve.booking.BookingExpired;
import com.snapserve.support.PostgresTestConfig;
import com.snapserve.support.TestAccounts;
import com.snapserve.support.TestAccounts.SignedIn;
import com.snapserve.support.TestMarketplace;
import java.io.IOException;
import java.net.ServerSocket;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/** With no mail server, and with a notification that can't be saved: bookings carry on. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(PostgresTestConfig.class)
@ExtendWith(OutputCaptureExtension.class)
class NotificationFailureIntegrationTest {

  @DynamicPropertySource
  static void mail(DynamicPropertyRegistry registry) {
    registry.add("spring.mail.host", () -> "127.0.0.1");
    registry.add("spring.mail.port", NotificationFailureIntegrationTest::closedPort);
  }

  @Autowired MockMvc mockMvc;
  @Autowired JdbcTemplate jdbc;
  @Autowired ApplicationEventPublisher events;
  @Autowired PlatformTransactionManager transactionManager;
  @MockitoSpyBean NotificationRepository notifications;

  @Test
  void anActionSucceedsAndTheNotificationIsSavedWithSmtpDown(CapturedOutput output)
      throws Exception {
    var market = new TestMarketplace(mockMvc, jdbc);
    var pro = market.pro("Ravi Kumar", "Licensed plumber", KOCHI);
    var customer = TestAccounts.customer(mockMvc);
    var booking = booking(market, customer, pro, Instant.now().plus(3, ChronoUnit.DAYS));

    mockMvc
        .perform(
            post("/api/v1/bookings/" + booking + "/accept")
                .header(HttpHeaders.AUTHORIZATION, pro.bearer()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("CONFIRMED"));

    await(output, "Could not send the booking-confirmed email");
    assertThat(count(customer)).isOne();
    assertThat(statusOf(booking)).isEqualTo("CONFIRMED");
  }

  @Test
  void aFailedWriteDoesNotUndoTheBooking(CapturedOutput output) throws Exception {
    var market = new TestMarketplace(mockMvc, jdbc);
    var pro = market.pro("Ravi Kumar", "Licensed plumber", KOCHI);
    var customer = TestAccounts.customer(mockMvc);
    var booking = booking(market, customer, pro, Instant.now().plus(3, ChronoUnit.DAYS));
    failSaving("Ravi Kumar declined your request");

    mockMvc
        .perform(
            post("/api/v1/bookings/" + booking + "/decline")
                .header(HttpHeaders.AUTHORIZATION, pro.bearer()))
        .andExpect(status().isOk());

    await(output, "Could not save Notice[BOOKING_DECLINED for booking " + booking);
    // The email doesn't depend on the row.
    await(output, "Could not send the booking-declined email");
    assertThat(count(customer)).isZero();
    assertThat(statusOf(booking)).isEqualTo("DECLINED");
  }

  @Test
  void oneRecipientsFailureDoesNotStopTheOther(CapturedOutput output) throws Exception {
    var market = new TestMarketplace(mockMvc, jdbc);
    var pro = market.pro("Ravi Kumar", "Licensed plumber", KOCHI);
    var customer = TestAccounts.customer(mockMvc);
    var start = Instant.now().minus(1, ChronoUnit.HOURS);
    var booking = booking(market, customer, pro, start);
    // The customer's news is written first, and fails.
    failSaving("Your request to Ravi Kumar expired");

    new TransactionTemplate(transactionManager)
        .executeWithoutResult(status ->
            events.publishEvent(new BookingExpired(booking, customer.id(), pro.id(), start)));

    await(output, "Could not save Notice[BOOKING_EXPIRED for booking " + booking);
    var deadline = System.nanoTime() + Duration.ofSeconds(15).toNanos();
    while (count(pro) == 0) {
      assertThat(System.nanoTime()).isLessThan(deadline);
      Thread.sleep(20);
    }
    assertThat(count(customer)).isZero();
  }

  private void failSaving(String title) {
    doThrow(new DataAccessResourceFailureException("no database"))
        .when(notifications)
        .save(argThat(news -> news != null && news.view().title().equals(title)));
  }

  private UUID booking(TestMarketplace market, SignedIn customer, SignedIn pro, Instant start)
      throws Exception {
    var tap = market.fixed(pro, PLUMBING, "Fix a leaking tap", 499, 60);
    return market.booking(
        customer.id(), pro.id(), tap, "REQUESTED", start, start.plusSeconds(3600));
  }

  private long count(SignedIn who) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM notifications WHERE recipient_id = ?", Long.class, who.id());
  }

  private String statusOf(UUID booking) {
    return jdbc.queryForObject("SELECT status FROM bookings WHERE id = ?", String.class, booking);
  }

  private static void await(CapturedOutput output, String line) throws InterruptedException {
    var deadline = System.nanoTime() + Duration.ofSeconds(20).toNanos();
    while (!output.getAll().contains(line)) {
      assertThat(System.nanoTime()).as("waiting for: %s", line).isLessThan(deadline);
      Thread.sleep(50);
    }
  }

  private static int closedPort() {
    try (var socket = new ServerSocket(0)) {
      return socket.getLocalPort();
    } catch (IOException e) {
      throw new IllegalStateException(e);
    }
  }
}
