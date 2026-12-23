package com.snapserve.notification;

import static com.snapserve.support.TestMarketplace.KOCHI;
import static com.snapserve.support.TestMarketplace.PLUMBING;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.snapserve.support.PostgresTestConfig;
import com.snapserve.support.TestAccounts;
import com.snapserve.support.TestAccounts.SignedIn;
import com.snapserve.support.TestMail;
import com.snapserve.support.TestMarketplace;
import java.util.List;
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

/** What a pro is told, in the app and by email, when an admin decides. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import({PostgresTestConfig.class, TestMail.class})
class ApprovalNotificationIntegrationTest {

  @Autowired MockMvc mockMvc;
  @Autowired JdbcTemplate jdbc;

  SignedIn admin;
  SignedIn pro;
  String proEmail;

  @BeforeEach
  void setUp() throws Exception {
    var market = new TestMarketplace(mockMvc, jdbc);
    admin = TestAccounts.admin(mockMvc);
    pro = market.pro("Ravi Kumar", "Licensed plumber", KOCHI);
    market.fixed(pro, PLUMBING, "Fix a leaking tap", 499, 60);
    market.underReview(pro);
    proEmail =
        jdbc.queryForObject("SELECT email FROM accounts WHERE id = ?", String.class, pro.id());
  }

  @Test
  void beingSentBackSendsTheReasonAndApprovalSaysTheyCanBeBooked() throws Exception {
    sendBack("Add a photo of your work.", 204);

    var mail = TestMail.await(proEmail, 1);
    assertThat(mail.getSubject()).isEqualTo("Your profile needs changes · SnapServe");
    assertThat(TestMail.part(mail, "text/plain"))
        .contains("Ravi Kumar", "“Add a photo of your work.”", "See what to change")
        .containsPattern("/pro/dashboard\\s");
    mockMvc
        .perform(get("/api/v1/notifications").header(HttpHeaders.AUTHORIZATION, pro.bearer()))
        .andExpect(jsonPath("$.items[0].type").value("PRO_SENT_BACK"))
        .andExpect(jsonPath("$.items[0].title").value("Your profile needs changes"))
        .andExpect(
            jsonPath("$.items[0].body")
                .value(
                    "“Add a photo of your work.” Make the changes, then send your profile for"
                        + " review again."))
        .andExpect(jsonPath("$.items[0].bookingId").value(org.hamcrest.Matchers.nullValue()));

    mockMvc
        .perform(
            post("/api/v1/providers/me/profile/review")
                .header(HttpHeaders.AUTHORIZATION, pro.bearer()))
        .andExpect(status().isNoContent());
    approve(204);
    // A repeat and a refused decision tell nobody anything.
    approve(204);
    sendBack("Too late", 409);

    var approved = TestMail.await(proEmail, 2);
    assertThat(approved.getSubject()).isEqualTo("You’re approved · SnapServe");
    assertThat(TestMail.part(approved, "text/plain"))
        .contains(
            "Your profile is approved",
            "Check that your services and working hours are up to date.");
    // Delivered in order on one thread, so another pro's news proves nothing else is on the way.
    settle();
    assertThat(TestMail.to(proEmail)).hasSize(2);
    assertThat(notified()).containsExactlyInAnyOrder("PRO_SENT_BACK", "PRO_APPROVED");
  }

  private void settle() throws Exception {
    var market = new TestMarketplace(mockMvc, jdbc);
    var other = market.pro("Meera Nair", "Electrician", KOCHI);
    market.fixed(other, PLUMBING, "Fix a switch", 299, 30);
    market.underReview(other);
    mockMvc
        .perform(
            put("/api/v1/admin/pros/" + other.id() + "/approval")
                .header(HttpHeaders.AUTHORIZATION, admin.bearer()))
        .andExpect(status().isNoContent());
    TestMail.await(
        jdbc.queryForObject("SELECT email FROM accounts WHERE id = ?", String.class, other.id()),
        1);
  }

  private void approve(int expected) throws Exception {
    mockMvc
        .perform(
            put("/api/v1/admin/pros/" + pro.id() + "/approval")
                .header(HttpHeaders.AUTHORIZATION, admin.bearer()))
        .andExpect(status().is(expected));
  }

  private void sendBack(String reason, int expected) throws Exception {
    mockMvc
        .perform(
            post("/api/v1/admin/pros/" + pro.id() + "/send-back")
                .header(HttpHeaders.AUTHORIZATION, admin.bearer())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"reason\": \"%s\"}".formatted(reason)))
        .andExpect(status().is(expected));
  }

  private List<String> notified() {
    return jdbc.queryForList(
        "SELECT type FROM notifications WHERE recipient_id = ?", String.class, pro.id());
  }
}
