package com.snapserve.admin;

import static com.snapserve.support.TestMarketplace.KOCHI;
import static com.snapserve.support.TestMarketplace.PLUMBING;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.snapserve.support.PostgresTestConfig;
import com.snapserve.support.TestAccounts;
import com.snapserve.support.TestAccounts.SignedIn;
import com.snapserve.support.TestMarketplace;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/** The queue of pros waiting for the Verified badge, and granting and revoking it. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(PostgresTestConfig.class)
class AdminVerificationIntegrationTest {

  private static final String PROS = "/api/v1/admin/pros";

  @Autowired MockMvc mockMvc;
  @Autowired JdbcTemplate jdbc;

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
  void theQueueListsOnboardedUnverifiedProsOldestFirstWithWhatJudgesThem() throws Exception {
    var older = listed("Older Pro");
    market.review(older, offering(older), 4, "Good");
    var newer = listed("Newer Pro");
    var unfinished = market.pro("Half Done", "Not set up", KOCHI);
    var suspended = listed("Gone Pro");
    market.suspend(suspended);
    var verified = listed("Already Verified");
    market.verify(verified);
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
        .andExpect(jsonPath("$.items[0].listed").value(true))
        .andExpect(jsonPath("$.items[1].reviewCount").value(0));
    assertThat(queuedIds(false))
        .doesNotContain(
            unfinished.id().toString(), suspended.id().toString(), verified.id().toString());
    assertThat(queuedIds(true)).contains(verified.id().toString());
  }

  @Test
  void grantingAndRevokingChangesTheBadgeEverywhereAndRecordsWhoGrantedIt() throws Exception {
    var pro = listed("Badge " + UUID.randomUUID().toString().substring(0, 8));
    var path = PROS + "/" + pro.id() + "/verification";

    admin.put_(path).andExpect(status().isNoContent());
    var first = verifiedAt(pro);
    assertThat(verifiedBy(pro)).isEqualTo(adminAccount.id());
    assertBadge(pro, true);
    assertThat(queuedIds(false)).doesNotContain(pro.id().toString());

    // Again: harmless, and the first grant is kept.
    admin.put_(path).andExpect(status().isNoContent());
    assertThat(verifiedAt(pro)).isEqualTo(first);

    admin.delete_(path).andExpect(status().isNoContent());
    admin.delete_(path).andExpect(status().isNoContent());
    assertThat(verifiedAt(pro)).isNull();
    assertThat(verifiedBy(pro)).isNull();
    assertBadge(pro, false);
    assertThat(queuedIds(false)).contains(pro.id().toString());
  }

  @Test
  void onlyAProWhoFinishedSettingUpCanBeVerified() throws Exception {
    var unfinished = market.pro("Half Done", "Not set up", KOCHI);

    admin.put_(PROS + "/" + unfinished.id() + "/verification").andExpect(status().isConflict());
    assertThat(verifiedAt(unfinished)).isNull();
    admin.put_(PROS + "/" + UUID.randomUUID() + "/verification").andExpect(status().isNotFound());
    admin
        .delete_(PROS + "/" + UUID.randomUUID() + "/verification")
        .andExpect(status().isNotFound());
  }

  private void assertBadge(SignedIn pro, boolean verified) throws Exception {
    mockMvc
        .perform(get("/api/v1/providers/" + pro.id()))
        .andExpect(jsonPath("$.verified").value(verified));
    var name =
        jdbc.queryForObject(
            "SELECT display_name FROM accounts WHERE id = ?", String.class, pro.id());
    mockMvc
        .perform(get("/api/v1/providers").param("q", name))
        .andExpect(jsonPath("$.items[0].verified").value(verified));
  }

  private SignedIn listed(String name) throws Exception {
    var pro = market.pro(name, "Licensed plumber", KOCHI);
    market.fixed(pro, PLUMBING, "Fix a leaking tap", 499, 60);
    return pro;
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

  private List<String> queuedIds(boolean verified) throws Exception {
    var ids = new ArrayList<String>();
    for (int page = 0; ; page++) {
      var json = admin.json(PROS + "?size=50&verified=" + verified + "&page=" + page);
      ids.addAll(JsonPath.read(json, "$.items[*].id"));
      if (page + 1 >= JsonPath.<Integer>read(json, "$.totalPages")) {
        return ids;
      }
    }
  }

  private Object verifiedAt(SignedIn pro) {
    return row(pro).get("verified_at");
  }

  private Object verifiedBy(SignedIn pro) {
    return row(pro).get("verified_by");
  }

  private Map<String, Object> row(SignedIn pro) {
    return jdbc.queryForMap(
        "SELECT verified_at, verified_by FROM provider_profiles WHERE account_id = ?", pro.id());
  }
}
