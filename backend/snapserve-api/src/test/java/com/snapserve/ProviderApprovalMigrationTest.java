package com.snapserve;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.snapserve.support.PostgresTestConfig;
import java.util.Map;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;

/** V3 on a database with the previous schema and pros already in it. */
class ProviderApprovalMigrationTest {

  @Test
  void verifiedProsStayApprovedAndTheRestAreUnderReview() {
    var database = PostgresTestConfig.emptyDataSource();
    Flyway.configure().dataSource(database).target("2").load().migrate();
    var jdbc = new JdbcTemplate(database);
    var admin = account(jdbc, "ADMIN");
    var verified = pro(jdbc, "now()", "now()", admin);
    var unverified = pro(jdbc, "now()", "NULL", null);
    var unfinished = pro(jdbc, "NULL", "NULL", null);

    Flyway.configure().dataSource(database).load().migrate();

    assertThat(decision(jdbc, verified))
        .containsEntry("approved", true)
        .containsEntry("approved_by", admin)
        .containsEntry("sent_back", false);
    for (var pro : new UUID[] {unverified, unfinished}) {
      assertThat(decision(jdbc, pro))
          .containsEntry("approved", false)
          .containsEntry("sent_back", false);
    }

    // The database now holds a decision to its rules.
    refused(jdbc, unfinished, "approved_at = now()");
    refused(jdbc, verified, "sent_back_at = now(), sent_back_reason = 'Both at once'");
    refused(jdbc, unverified, "sent_back_at = now()");
    refused(jdbc, unverified, "sent_back_reason = 'No time'");
    refused(jdbc, unverified, "sent_back_at = now(), sent_back_reason = '   '");
    refused(jdbc, unverified, "sent_back_at = now(), sent_back_reason = repeat('x', 501)");
    assertThat(set(jdbc, unverified, "sent_back_at = now(), sent_back_reason = 'Add a photo'"))
        .isOne();
  }

  private static UUID account(JdbcTemplate jdbc, String role) {
    var id = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO accounts (id, email, password_hash, role, display_name)"
            + " VALUES (?, ?, 'x', ?, 'Someone')",
        id,
        id + "@example.com",
        role);
    return id;
  }

  private static UUID pro(JdbcTemplate jdbc, String setUp, String verified, UUID by) {
    var id = account(jdbc, "PROVIDER");
    jdbc.update(
        "INSERT INTO provider_profiles (account_id, onboarding_completed_at, verified_at,"
            + " verified_by) VALUES (?, "
            + setUp
            + ", "
            + verified
            + ", ?)",
        id,
        by);
    return id;
  }

  private static Map<String, Object> decision(JdbcTemplate jdbc, UUID id) {
    return jdbc.queryForMap(
        "SELECT approved_at IS NOT NULL AS approved, approved_by,"
            + " sent_back_at IS NOT NULL AS sent_back FROM provider_profiles WHERE account_id = ?",
        id);
  }

  private static int set(JdbcTemplate jdbc, UUID id, String change) {
    return jdbc.update("UPDATE provider_profiles SET " + change + " WHERE account_id = ?", id);
  }

  private static void refused(JdbcTemplate jdbc, UUID id, String change) {
    assertThatThrownBy(() -> set(jdbc, id, change))
        .isInstanceOf(DataIntegrityViolationException.class);
  }
}
