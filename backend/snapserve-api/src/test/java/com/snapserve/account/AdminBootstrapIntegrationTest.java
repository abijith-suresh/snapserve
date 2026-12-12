package com.snapserve.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.snapserve.support.PostgresTestConfig;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.DefaultApplicationArguments;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/** The first admin comes from app.admin.* (set in application-test.yml) at startup. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(PostgresTestConfig.class)
@ExtendWith(OutputCaptureExtension.class)
class AdminBootstrapIntegrationTest {

  private static final String ADMIN_EMAIL = "admin@snapserve.test";
  private static final String ADMIN_PASSWORD = "admin-password-for-tests";

  @Autowired AccountService accounts;
  @Autowired AccountRepository accountRepository;
  @Autowired JdbcTemplate jdbc;
  @Autowired MockMvc mockMvc;

  @Test
  void firstAdminExistsAfterStartupAndCanLogIn() throws Exception {
    assertThat(adminsWithEmail(ADMIN_EMAIL)).isOne();
    mockMvc
        .perform(
            post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"email": "%s", "password": "%s"}
                    """
                        .formatted(ADMIN_EMAIL, ADMIN_PASSWORD)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.account.role").value("ADMIN"))
        .andExpect(jsonPath("$.account.displayName").value("Test Admin"));
  }

  @Test
  void adminHasNoCustomerOrProviderProfile() {
    var id = accountRepository.findByEmail(ADMIN_EMAIL).orElseThrow().id();
    assertThat(
            jdbc.queryForObject(
                "SELECT (SELECT count(*) FROM customer_profiles WHERE account_id = ?)"
                    + " + (SELECT count(*) FROM provider_profiles WHERE account_id = ?)",
                Integer.class,
                id,
                id))
        .isZero();
  }

  @Test
  void runningAgainIsANoOp(CapturedOutput output) throws Exception {
    long admins = adminCount();
    var other = new AdminProperties("second-admin@snapserve.test", "another-long-password", "Two");
    new AdminBootstrap(accounts, other).run(new DefaultApplicationArguments());
    new AdminBootstrap(accounts, adminProperties()).run(new DefaultApplicationArguments());

    assertThat(adminCount()).isEqualTo(admins);
    assertThat(accountRepository.findByEmail("second-admin@snapserve.test")).isEmpty();
    assertThat(output.getAll()).contains("An admin account already exists");
  }

  @Test
  void unsetEmailSkipsCleanly(CapturedOutput output) throws Exception {
    long admins = adminCount();
    new AdminBootstrap(accounts, new AdminProperties(null, null, "Admin"))
        .run(new DefaultApplicationArguments());
    new AdminBootstrap(accounts, new AdminProperties("", "", "Admin"))
        .run(new DefaultApplicationArguments());

    assertThat(adminCount()).isEqualTo(admins);
    assertThat(output.getAll()).contains("ADMIN_EMAIL is not set");
  }

  @Test
  void misconfiguredAdminFailsLoudly() {
    assertThatThrownBy(() -> bootstrap(new AdminProperties("a@b.test", null, "Admin")))
        .hasMessageContaining("ADMIN_PASSWORD must be set");
    assertThatThrownBy(() -> bootstrap(new AdminProperties("a@b.test", "short", "Admin")))
        .hasMessageContaining("ADMIN_PASSWORD must be 10 to 72 bytes");
  }

  @Test
  void passwordIsNeverLogged(CapturedOutput output) throws Exception {
    new AdminBootstrap(accounts, adminProperties()).run(new DefaultApplicationArguments());
    assertThat(output.getAll()).doesNotContain(ADMIN_PASSWORD);
  }

  // Every integration test shares one database, and other tests insert admins of their own, so
  // these count only what the bootstrap itself could have changed.
  private long adminCount() {
    return jdbc.queryForObject("SELECT count(*) FROM accounts WHERE role = 'ADMIN'", Long.class);
  }

  private long adminsWithEmail(String email) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM accounts WHERE role = 'ADMIN' AND email = ?", Long.class, email);
  }

  private void bootstrap(AdminProperties properties) throws Exception {
    new AdminBootstrap(accounts, properties).run(new DefaultApplicationArguments());
  }

  private static AdminProperties adminProperties() {
    return new AdminProperties(ADMIN_EMAIL, ADMIN_PASSWORD, "Test Admin");
  }
}
