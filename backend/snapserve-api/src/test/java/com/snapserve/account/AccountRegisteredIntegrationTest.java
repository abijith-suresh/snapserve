package com.snapserve.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.snapserve.support.PostgresTestConfig;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.context.event.EventListener;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * Sign-up announces new accounts with {@link AccountRegistered}, inside its transaction: the
 * provider module creates the pro's profile from it, and a listener that fails undoes the sign-up.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import({PostgresTestConfig.class, AccountRegisteredIntegrationTest.FailingListener.class})
class AccountRegisteredIntegrationTest {

  @Autowired MockMvc mockMvc;
  @Autowired JdbcTemplate jdbc;

  @AfterEach
  void stopFailing() {
    FailingListener.FAIL.set(false);
  }

  @Test
  void aProSignUpCreatesTheProviderProfile() throws Exception {
    var result =
        register("pro-" + UUID.randomUUID() + "@example.com", "PROVIDER")
            .andExpect(status().isCreated())
            .andReturn();
    var id =
        UUID.fromString(
            JsonPath.read(
                result.getResponse().getContentAsString(StandardCharsets.UTF_8), "$.account.id"));

    assertThat(count("SELECT count(*) FROM provider_profiles WHERE account_id = ?", id)).isOne();
    assertThat(count("SELECT count(*) FROM customer_profiles WHERE account_id = ?", id)).isZero();
  }

  @Test
  void aFailingListenerRollsTheSignUpBack() throws Exception {
    FailingListener.FAIL.set(true);
    var email = "rollback-" + UUID.randomUUID() + "@example.com";

    register(email, "PROVIDER").andExpect(status().isInternalServerError());

    assertThat(count("SELECT count(*) FROM accounts WHERE email = ?", email)).isZero();
    assertThat(
            count(
                "SELECT count(*) FROM provider_profiles p JOIN accounts a ON a.id = p.account_id"
                    + " WHERE a.email = ?",
                email))
        .isZero();
  }

  private ResultActions register(String email, String role) throws Exception {
    return mockMvc.perform(
        post("/api/v1/auth/register")
            .contentType(MediaType.APPLICATION_JSON)
            .content(
                """
                {"displayName": "Ravi", "email": "%s", "password": "correct horse battery",
                 "role": "%s"}
                """
                    .formatted(email, role)));
  }

  private int count(String sql, Object arg) {
    var value = jdbc.queryForObject(sql, Integer.class, arg);
    return value == null ? 0 : value;
  }

  /** A second listener that can be told to fail, so the sign-up's rollback can be observed. */
  static class FailingListener {

    static final AtomicBoolean FAIL = new AtomicBoolean();

    @EventListener
    public void onAccountRegistered(AccountRegistered event) {
      if (FAIL.get()) {
        throw new IllegalStateException("listener failed for " + event.accountId());
      }
    }
  }
}
