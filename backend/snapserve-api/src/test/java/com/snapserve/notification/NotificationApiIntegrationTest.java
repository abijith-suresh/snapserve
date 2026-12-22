package com.snapserve.notification;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.snapserve.support.PostgresTestConfig;
import com.snapserve.support.TestAccounts;
import com.snapserve.support.TestAccounts.SignedIn;
import java.time.Instant;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/** Reading and marking one's own notifications, and nobody else's. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(PostgresTestConfig.class)
class NotificationApiIntegrationTest {

  private static final String URL = "/api/v1/notifications";

  @Autowired MockMvc mockMvc;
  @Autowired JdbcTemplate jdbc;

  @Test
  void listsOnlyTheirOwnNewestFirstAPageAtATime() throws Exception {
    var me = TestAccounts.customer(mockMvc);
    var other = TestAccounts.customer(mockMvc);
    notification(me, "Oldest", "2026-01-01T00:00:00Z");
    notification(me, "Newest", "2026-03-01T00:00:00Z");
    notification(me, "Middle", "2026-02-01T00:00:00Z");
    notification(other, "Not mine", "2026-04-01T00:00:00Z");

    as(me, get(URL + "?size=2"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalItems").value(3))
        .andExpect(jsonPath("$.totalPages").value(2))
        .andExpect(jsonPath("$.items[0].title").value("Newest"))
        .andExpect(jsonPath("$.items[0].type").value("BOOKING_CONFIRMED"))
        .andExpect(jsonPath("$.items[0].read").value(false))
        .andExpect(jsonPath("$.items[1].title").value("Middle"));
    as(me, get(URL + "?size=2&page=1")).andExpect(jsonPath("$.items[0].title").value("Oldest"));
    as(me, get(URL + "?size=51")).andExpect(status().isBadRequest());
  }

  @Test
  void markingOneReadLowersTheCountAndKeepsTheFirstTime() throws Exception {
    var me = TestAccounts.customer(mockMvc);
    var first = notification(me, "One", "2026-01-01T00:00:00Z");
    notification(me, "Two", "2026-01-02T00:00:00Z");
    unread(me, 2);

    as(me, post(URL + "/" + first + "/read")).andExpect(status().isNoContent());
    var readAt = readAt(first);
    as(me, post(URL + "/" + first + "/read")).andExpect(status().isNoContent());

    assertThat(readAt).isNotNull().isEqualTo(readAt(first));
    unread(me, 1);
  }

  @Test
  void someoneElsesNotificationDoesNotExist() throws Exception {
    var me = TestAccounts.customer(mockMvc);
    var other = TestAccounts.pro(mockMvc, "Ravi Kumar");
    var theirs = notification(other, "Theirs", "2026-01-01T00:00:00Z");

    as(me, post(URL + "/" + theirs + "/read")).andExpect(status().isNotFound());
    as(me, post(URL + "/" + UUID.randomUUID() + "/read")).andExpect(status().isNotFound());
    as(me, post(URL + "/read-all")).andExpect(status().isNoContent());
    as(me, get(URL)).andExpect(jsonPath("$.totalItems").value(0));

    assertThat(readAt(theirs)).isNull();
    unread(other, 1);
  }

  @Test
  void markAllReadClearsTheCount() throws Exception {
    var me = TestAccounts.customer(mockMvc);
    notification(me, "One", "2026-01-01T00:00:00Z");
    notification(me, "Two", "2026-01-02T00:00:00Z");

    as(me, post(URL + "/read-all")).andExpect(status().isNoContent());

    unread(me, 0);
    as(me, get(URL)).andExpect(jsonPath("$.items[0].read").value(true));
  }

  @Test
  void everyEndpointNeedsAnActiveAccount() throws Exception {
    mockMvc.perform(get(URL)).andExpect(status().isUnauthorized());
    mockMvc.perform(get(URL + "/unread-count")).andExpect(status().isUnauthorized());
    mockMvc.perform(post(URL + "/read-all")).andExpect(status().isUnauthorized());
    mockMvc
        .perform(post(URL + "/" + UUID.randomUUID() + "/read"))
        .andExpect(status().isUnauthorized());

    var suspended = TestAccounts.customer(mockMvc);
    jdbc.update("UPDATE accounts SET suspended_at = now() WHERE id = ?", suspended.id());
    as(suspended, get(URL)).andExpect(status().isForbidden());
    as(suspended, get(URL + "/unread-count")).andExpect(status().isForbidden());
  }

  @Test
  void aLongTitleIsCutToFitWithoutSplittingACharacter() {
    var title = "a".repeat(198) + "😀" + "tail";

    assertThat(Notification.fit(title)).isEqualTo("a".repeat(198) + "…");
    assertThat(Notification.fit("Short")).isEqualTo("Short");
  }

  private void unread(SignedIn who, int count) throws Exception {
    as(who, get(URL + "/unread-count")).andExpect(jsonPath("$.unread").value(count));
  }

  private ResultActions as(
      SignedIn who,
      org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder request)
      throws Exception {
    return mockMvc.perform(request.header(HttpHeaders.AUTHORIZATION, who.bearer()));
  }

  private UUID notification(SignedIn who, String title, String createdAt) {
    var id = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO notifications (id, recipient_id, type, title, body, created_at)"
            + " VALUES (?, ?, 'BOOKING_CONFIRMED', ?, 'Body', ?)",
        id,
        who.id(),
        title,
        java.sql.Timestamp.from(Instant.parse(createdAt)));
    return id;
  }

  private Instant readAt(UUID id) {
    var time =
        jdbc.queryForObject(
            "SELECT read_at FROM notifications WHERE id = ?", java.sql.Timestamp.class, id);
    return time == null ? null : time.toInstant();
  }
}
