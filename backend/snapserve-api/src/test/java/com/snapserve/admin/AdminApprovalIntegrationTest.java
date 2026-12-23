package com.snapserve.admin;

import static com.snapserve.support.TestMarketplace.KOCHI;
import static com.snapserve.support.TestMarketplace.PLUMBING;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.snapserve.support.PostgresTestConfig;
import com.snapserve.support.TestAccounts;
import com.snapserve.support.TestAccounts.SignedIn;
import com.snapserve.support.TestMarketplace;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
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
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/** The queue of pros under review, and approving, sending back and sending in again. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(PostgresTestConfig.class)
class AdminApprovalIntegrationTest {

  private static final String PROS = "/api/v1/admin/pros";
  private static final String MY_PROFILE = "/api/v1/providers/me/profile";
  private static final String SUSPENDED =
      "This account is suspended. An admin has to reinstate it first.";

  @Autowired MockMvc mockMvc;
  @Autowired JdbcTemplate jdbc;
  @Autowired DataSource dataSource;

  TestMarketplace market;
  SignedIn adminAccount;
  AdminApi admin;

  @BeforeEach
  void setUp() throws Exception {
    market = new TestMarketplace(mockMvc, jdbc);
    adminAccount = TestAccounts.admin(mockMvc);
    admin = new AdminApi(mockMvc, adminAccount);
  }

  @Test
  void theQueueListsProsUnderReviewOldestFirstWithWhatJudgesThem() throws Exception {
    var older = waiting("Older Pro");
    market.review(older, offering(older), 4, "Good");
    var newer = waiting("Newer Pro");
    var unfinished = market.pro("Half Done", "Not set up", KOCHI);
    var suspended = waiting("Gone Pro");
    market.suspend(suspended);
    var approved = waiting("Already Approved");
    approve(approved).andExpect(status().isNoContent());
    var sentBack = waiting("Sent Back");
    sendBack(sentBack, "Add a photo").andExpect(status().isNoContent());
    // Joined long ago, so these two head the queue whatever other tests left behind.
    joined(older, "2000-01-01T00:00:00Z");
    joined(newer, "2000-01-02T00:00:00Z");

    admin
        .get_(PROS + "?size=50")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items[0].id").value(older.id().toString()))
        .andExpect(jsonPath("$.items[1].id").value(newer.id().toString()))
        .andExpect(jsonPath("$.items[0].displayName").value("Older Pro"))
        .andExpect(jsonPath("$.items[0].headline").value("Licensed plumber"))
        .andExpect(jsonPath("$.items[0].bio").value("Careful, tidy work."))
        .andExpect(jsonPath("$.items[0].cities[0].name").value("Kochi"))
        .andExpect(jsonPath("$.items[0].services[0].title").value("Fix a leaking tap"))
        .andExpect(jsonPath("$.items[0].services[0].categoryName").value("Plumbing"))
        .andExpect(jsonPath("$.items[0].services[0].price").value(499.0))
        .andExpect(jsonPath("$.items[0].joinedAt").value("2000-01-01T00:00:00Z"))
        .andExpect(jsonPath("$.items[0].rating").value(4.0))
        .andExpect(jsonPath("$.items[0].reviewCount").value(1))
        .andExpect(jsonPath("$.items[1].reviewCount").value(0));
    assertThat(queuedIds())
        .doesNotContain(
            unfinished.id().toString(),
            suspended.id().toString(),
            approved.id().toString(),
            sentBack.id().toString());
  }

  @Test
  void approvingListsTheProAtOnceAndRecordsWhoDidOnce() throws Exception {
    var pro = waiting("Ravi Kumar");
    assertState(pro, "UNDER_REVIEW", null, false);
    publicPage(pro).andExpect(status().isNotFound());

    approve(pro).andExpect(status().isNoContent());
    var first = row(pro);
    assertThat(first.get("approved_by")).isEqualTo(adminAccount.id());
    assertState(pro, "APPROVED", null, true);
    publicPage(pro).andExpect(status().isOk()).andExpect(jsonPath("$.verified").doesNotExist());
    assertThat(queuedIds()).doesNotContain(pro.id().toString());

    // Again: harmless, and the first approval is kept.
    approve(pro).andExpect(status().isNoContent());
    assertThat(row(pro)).isEqualTo(first);
  }

  @Test
  void anApprovedProStaysApprovedWhateverTheyEdit() throws Exception {
    var pro = waiting("Ravi Kumar");
    approve(pro).andExpect(status().isNoContent());

    saveProfile(pro, "A different headline");
    mockMvc
        .perform(
            patch("/api/v1/providers/me/offerings/" + offering(pro))
                .header(HttpHeaders.AUTHORIZATION, pro.bearer())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"title\": \"Fix any tap\", \"price\": 999}"))
        .andExpect(status().isOk());

    assertState(pro, "APPROVED", null, true);
  }

  @Test
  void aSentBackProSeesWhyAndCanFixThingsAndSendThemAgain() throws Exception {
    var pro = waiting("Ravi Kumar");

    sendBack(pro, "  Say which areas you cover.  ").andExpect(status().isNoContent());
    assertState(pro, "SENT_BACK", "Say which areas you cover.", false);
    assertThat(row(pro).get("sent_back_by")).isEqualTo(adminAccount.id());
    assertThat(queuedIds()).doesNotContain(pro.id().toString());
    publicPage(pro).andExpect(status().isNotFound());

    // Editing alone doesn't put them back.
    saveProfile(pro, "Plumber across Kochi");
    assertState(pro, "SENT_BACK", "Say which areas you cover.", false);

    resubmit(pro).andExpect(status().isNoContent());
    assertState(pro, "UNDER_REVIEW", null, false);
    assertThat(queuedIds()).contains(pro.id().toString());
    // A second press is harmless.
    resubmit(pro).andExpect(status().isNoContent());

    approve(pro).andExpect(status().isNoContent());
    assertState(pro, "APPROVED", null, true);
  }

  @Test
  void decisionsThatDontFitWhereTheProStandsAreRefused() throws Exception {
    var unfinished = market.pro("Half Done", "Not set up", KOCHI);
    approve(unfinished).andExpect(status().isConflict());
    sendBack(unfinished, "Finish it").andExpect(status().isConflict());
    resubmit(unfinished).andExpect(status().isConflict());
    assertState(unfinished, null, null, false);

    var approved = waiting("Approved");
    approve(approved).andExpect(status().isNoContent());
    sendBack(approved, "Too late")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.detail").value(org.hamcrest.Matchers.containsString("Suspend")));
    resubmit(approved).andExpect(status().isConflict());
    assertState(approved, "APPROVED", null, true);

    var sentBack = waiting("Sent Back");
    sendBack(sentBack, "Add a photo").andExpect(status().isNoContent());
    approve(sentBack).andExpect(status().isConflict());
    sendBack(sentBack, "Something else").andExpect(status().isConflict());
    assertState(sentBack, "SENT_BACK", "Add a photo", false);

    // Nothing to judge: every service is paused.
    market.pause(sentBack, offering(sentBack));
    resubmit(sentBack).andExpect(status().isConflict());
    assertState(sentBack, "SENT_BACK", "Add a photo", false);

    var nobody = PROS + "/" + UUID.randomUUID();
    admin.put_(nobody + "/approval").andExpect(status().isNotFound());
    admin.postJson(nobody + "/send-back", "{\"reason\": \"x\"}").andExpect(status().isNotFound());
  }

  @Test
  void sendingBackNeedsAReasonOfAtMostFiveHundredCharacters() throws Exception {
    var pro = waiting("Ravi Kumar");

    for (var reason : List.of("", "   ", "x".repeat(501))) {
      sendBack(pro, reason)
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.fieldErrors.reason").exists());
    }
    admin.postJson(PROS + "/" + pro.id() + "/send-back", "{}").andExpect(status().isBadRequest());
    assertState(pro, "UNDER_REVIEW", null, false);

    sendBack(pro, "x".repeat(500)).andExpect(status().isNoContent());
  }

  @Test
  void onlyAdminsDecide() throws Exception {
    var pro = waiting("Ravi Kumar");
    var path = PROS + "/" + pro.id();

    for (var account : List.of(pro, TestAccounts.customer(mockMvc))) {
      var other = new AdminApi(mockMvc, account);
      other.get_(PROS).andExpect(status().isForbidden());
      other.put_(path + "/approval").andExpect(status().isForbidden());
      other.postJson(path + "/send-back", "{\"reason\": \"x\"}").andExpect(status().isForbidden());
    }
    mockMvc.perform(put(path + "/approval")).andExpect(status().isUnauthorized());
    mockMvc.perform(post(MY_PROFILE + "/review")).andExpect(status().isUnauthorized());
    resubmit(TestAccounts.customer(mockMvc)).andExpect(status().isForbidden());
    assertState(pro, "UNDER_REVIEW", null, false);
  }

  /**
   * Both decisions wait for the pro's row, which the test holds, then run one after the other: one
   * wins and the other is told so.
   */
  @Test
  void approvingAndSendingBackAtOnceLetExactlyOneThrough() throws Exception {
    var pro = waiting("Ravi Kumar");

    try (var pool = Executors.newFixedThreadPool(2);
        var gate = dataSource.getConnection()) {
      gate.setAutoCommit(false);
      lockRow(gate, pro);
      Callable<Integer> approving = () -> code(approve(pro));
      Callable<Integer> sendingBack = () -> code(sendBack(pro, "Add a photo"));
      var approval = pool.submit(approving);
      var refusal = pool.submit(sendingBack);
      awaitWaiting(2);
      gate.commit();

      var codes =
          new ArrayList<>(
              List.of(approval.get(30, TimeUnit.SECONDS), refusal.get(30, TimeUnit.SECONDS)));
      assertThat(codes).containsExactlyInAnyOrder(204, 409);
      var approved = codes.getFirst() == 204;
      assertState(
          pro, approved ? "APPROVED" : "SENT_BACK", approved ? null : "Add a photo", approved);
    }
  }

  @Test
  void aSuspendedProCantBeApproved() throws Exception {
    var pro = waiting("Ravi Kumar");
    market.suspend(pro);

    approve(pro).andExpect(status().isConflict()).andExpect(jsonPath("$.detail").value(SUSPENDED));

    assertThat(row(pro).get("approved_at")).isNull();
  }

  @Test
  void aSuspendedProCantBeSentBack() throws Exception {
    var pro = waiting("Ravi Kumar");
    market.suspend(pro);

    sendBack(pro, "Add a photo")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.detail").value(SUSPENDED));

    assertThat(row(pro).get("sent_back_at")).isNull();
  }

  /**
   * The request is let in while the account is active and then waits for the pro's row, so only a
   * check made after taking the lock can see the suspension.
   */
  @Test
  void aProSuspendedWhileSendingInAgainIsRefused() throws Exception {
    var pro = waiting("Ravi Kumar");
    sendBack(pro, "Add a photo").andExpect(status().isNoContent());

    try (var pool = Executors.newSingleThreadExecutor();
        var gate = dataSource.getConnection()) {
      gate.setAutoCommit(false);
      lockRow(gate, pro);
      var sending = pool.submit(() -> resubmit(pro).andReturn().getResponse());
      awaitWaiting(1);
      try (var suspend =
          gate.prepareStatement("UPDATE accounts SET suspended_at = now() WHERE id = ?")) {
        suspend.setObject(1, pro.id());
        suspend.executeUpdate();
      }
      gate.commit();

      var response = sending.get(30, TimeUnit.SECONDS);
      assertThat(response.getStatus()).isEqualTo(409);
      assertThat(JsonPath.<String>read(response.getContentAsString(), "$.detail"))
          .isEqualTo(SUSPENDED);
    }
    assertThat(row(pro).get("sent_back_at")).isNotNull();
  }

  // --- helpers --------------------------------------------------------------------------------

  private static void lockRow(Connection gate, SignedIn pro) throws SQLException {
    try (var lock =
        gate.prepareStatement("SELECT 1 FROM provider_profiles WHERE account_id = ? FOR UPDATE")) {
      lock.setObject(1, pro.id());
      lock.executeQuery().close();
    }
  }

  private SignedIn waiting(String name) throws Exception {
    var pro = market.pro(name, "Licensed plumber", KOCHI);
    market.fixed(pro, PLUMBING, "Fix a leaking tap", 499, 60);
    market.underReview(pro);
    return pro;
  }

  private ResultActions approve(SignedIn pro) throws Exception {
    return admin.put_(PROS + "/" + pro.id() + "/approval");
  }

  private ResultActions sendBack(SignedIn pro, String reason) throws Exception {
    return admin.postJson(
        PROS + "/" + pro.id() + "/send-back", "{\"reason\": \"%s\"}".formatted(reason));
  }

  private ResultActions resubmit(SignedIn pro) throws Exception {
    return mockMvc.perform(
        post(MY_PROFILE + "/review").header(HttpHeaders.AUTHORIZATION, pro.bearer()));
  }

  private ResultActions publicPage(SignedIn pro) throws Exception {
    return mockMvc.perform(get("/api/v1/providers/" + pro.id()));
  }

  private void saveProfile(SignedIn pro, String headline) throws Exception {
    mockMvc
        .perform(
            put(MY_PROFILE)
                .header(HttpHeaders.AUTHORIZATION, pro.bearer())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"displayName": "Ravi Kumar", "headline": "%s", "bio": "Tidy work.",
                     "phone": "+91 98765 43210", "cityIds": ["%s"]}
                    """
                        .formatted(headline, KOCHI)))
        .andExpect(status().isOk());
  }

  private void assertState(SignedIn pro, String approval, String reason, boolean listed)
      throws Exception {
    var json =
        AdminApi.body(
            mockMvc
                .perform(get(MY_PROFILE).header(HttpHeaders.AUTHORIZATION, pro.bearer()))
                .andExpect(status().isOk()));
    assertThat(JsonPath.<String>read(json, "$.approval")).isEqualTo(approval);
    assertThat(JsonPath.<String>read(json, "$.sentBackReason")).isEqualTo(reason);
    assertThat(JsonPath.<Boolean>read(json, "$.publiclyVisible")).isEqualTo(listed);
  }

  private static int code(ResultActions result) {
    return result.andReturn().getResponse().getStatus();
  }

  private void awaitWaiting(int count) throws InterruptedException {
    var deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(30);
    while (jdbc.queryForObject(
            "SELECT count(*) FROM pg_stat_activity"
                + " WHERE datname = current_database() AND wait_event_type = 'Lock'",
            Integer.class)
        < count) {
      if (System.nanoTime() > deadline) {
        throw new AssertionError("The decisions never queued up");
      }
      Thread.sleep(20);
    }
  }

  private UUID offering(SignedIn pro) {
    return jdbc.queryForObject(
        "SELECT id FROM service_offerings WHERE provider_id = ?", UUID.class, pro.id());
  }

  private void joined(SignedIn pro, String at) {
    jdbc.update(
        "UPDATE provider_profiles SET created_at = ?::timestamptz WHERE account_id = ?",
        at,
        pro.id());
  }

  private List<String> queuedIds() throws Exception {
    var ids = new ArrayList<String>();
    for (int page = 0; ; page++) {
      var json = admin.json(PROS + "?size=50&page=" + page);
      ids.addAll(JsonPath.read(json, "$.items[*].id"));
      if (page + 1 >= JsonPath.<Integer>read(json, "$.totalPages")) {
        return ids;
      }
    }
  }

  private Map<String, Object> row(SignedIn pro) {
    return jdbc.queryForMap(
        "SELECT approved_at, approved_by, sent_back_at, sent_back_by FROM provider_profiles"
            + " WHERE account_id = ?",
        pro.id());
  }
}
