package com.snapserve.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

import com.jayway.jsonpath.JsonPath;
import com.snapserve.support.PostgresTestConfig;
import com.snapserve.support.TestMail;
import jakarta.servlet.http.Cookie;
import java.time.Instant;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.regex.Pattern;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * A password reset running at the same moment as something that read the old password. The password
 * encoder is a gate: one request is held in the middle of its password work while the other is
 * started, so each interleaving happens on purpose rather than by luck.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import({
  PostgresTestConfig.class,
  TestMail.class,
  PasswordResetRaceIntegrationTest.GateConfig.class
})
class PasswordResetRaceIntegrationTest {

  private static final String OLD = "correct horse battery";
  private static final String RESET = "a brand new passphrase";
  private static final String CHANGED = "something else entirely";
  private static final Pattern TOKEN = Pattern.compile("#token=([A-Za-z0-9_-]{43})");

  @TestConfiguration(proxyBeanMethods = false)
  static class GateConfig {
    @Bean
    @Primary
    Gate gate() {
      return new Gate();
    }
  }

  /** BCrypt that can hold the next caller working on a given password until it is released. */
  static class Gate implements PasswordEncoder {
    private final PasswordEncoder bcrypt = new BCryptPasswordEncoder();
    private volatile String armed;
    private volatile CountDownLatch reached;
    private volatile CountDownLatch released;

    void holdNext(String password) {
      reached = new CountDownLatch(1);
      released = new CountDownLatch(1);
      armed = password;
    }

    void awaitHeld() throws InterruptedException {
      assertThat(reached.await(10, TimeUnit.SECONDS)).isTrue();
    }

    void release() {
      armed = null;
      if (released != null) {
        released.countDown();
      }
    }

    @Override
    public String encode(CharSequence password) {
      pause(password);
      return bcrypt.encode(password);
    }

    @Override
    public boolean matches(CharSequence password, String hash) {
      pause(password);
      return bcrypt.matches(password, hash);
    }

    private void pause(CharSequence password) {
      synchronized (this) {
        if (!password.toString().equals(armed)) {
          return;
        }
        armed = null;
      }
      reached.countDown();
      try {
        released.await(20, TimeUnit.SECONDS);
      } catch (InterruptedException e) {
        Thread.currentThread().interrupt();
      }
    }
  }

  @Autowired MockMvc mockMvc;
  @Autowired Gate gate;
  @Autowired AccountRepository accounts;
  @Autowired RefreshTokenFamilyRepository families;
  @Autowired JdbcTemplate jdbc;
  @Autowired PlatformTransactionManager transactionManager;

  private final ExecutorService pool = Executors.newFixedThreadPool(2);

  @AfterEach
  void open() {
    gate.release();
    pool.shutdownNow();
  }

  @Test
  void aResetWaitsForALoginInProgressAndEndsItsSession() throws Exception {
    var email = signUp();
    var token = resetToken(email);

    gate.holdNext(OLD);
    var login = pool.submit(() -> login(email, OLD));
    gate.awaitHeld();
    var reset = pool.submit(() -> reset(token));
    assertStillWaiting(reset);
    gate.release();

    var session = login.get(20, TimeUnit.SECONDS);
    assertThat(session.getStatus()).isEqualTo(200);
    assertThat(reset.get(20, TimeUnit.SECONDS).getStatus()).isEqualTo(204);
    assertEnded(session.getCookie("snapserve_refresh"));
    assertThat(login(email, OLD).getStatus()).isEqualTo(401);
  }

  @Test
  void aLoginWaitsForAResetInProgressAndRefusesTheOldPassword() throws Exception {
    var email = signUp();
    var token = resetToken(email);

    gate.holdNext(RESET);
    var reset = pool.submit(() -> reset(token));
    gate.awaitHeld();
    var login = pool.submit(() -> login(email, OLD));
    assertStillWaiting(login);
    gate.release();

    assertThat(reset.get(20, TimeUnit.SECONDS).getStatus()).isEqualTo(204);
    var refused = login.get(20, TimeUnit.SECONDS);
    assertThat(refused.getStatus()).isEqualTo(401);
    assertThat(refused.getCookie("snapserve_refresh")).isNull();
  }

  @Test
  void aResetWaitsForAPasswordChangeInProgressAndFindsItsLinkCancelled() throws Exception {
    var email = signUp();
    var bearer = bearer(email);
    var token = resetToken(email);

    gate.holdNext(OLD);
    var change = pool.submit(() -> change(bearer));
    gate.awaitHeld();
    var reset = pool.submit(() -> reset(token));
    assertStillWaiting(reset);
    gate.release();

    assertThat(change.get(20, TimeUnit.SECONDS).getStatus()).isEqualTo(200);
    assertThat(reset.get(20, TimeUnit.SECONDS).getStatus()).isEqualTo(410);
    assertThat(login(email, OLD).getStatus()).isEqualTo(401);
    assertThat(login(email, RESET).getStatus()).isEqualTo(401);
    assertThat(login(email, CHANGED).getStatus()).isEqualTo(200);
  }

  @Test
  void aPasswordChangeWaitsForAResetInProgressAndRefusesTheOldPassword() throws Exception {
    var email = signUp();
    var bearer = bearer(email);
    var token = resetToken(email);

    gate.holdNext(RESET);
    var reset = pool.submit(() -> reset(token));
    gate.awaitHeld();
    var change = pool.submit(() -> change(bearer));
    assertStillWaiting(change);
    gate.release();

    assertThat(reset.get(20, TimeUnit.SECONDS).getStatus()).isEqualTo(204);
    var refused = change.get(20, TimeUnit.SECONDS);
    assertThat(refused.getStatus()).isEqualTo(400);
    assertThat(refused.getCookie("snapserve_refresh")).isNull();
    assertThat(login(email, CHANGED).getStatus()).isEqualTo(401);
    assertThat(login(email, RESET).getStatus()).isEqualTo(200);
  }

  @Test
  void aProfileEditLoadedBeforeAResetDoesNotPutTheOldPasswordBack() throws Exception {
    var email = signUp();
    var token = resetToken(email);

    new TransactionTemplate(transactionManager)
        .executeWithoutResult(tx -> {
          var account = accounts.findByEmail(email).orElseThrow();
          assertResets(token);
          account.updateContact("Asha R.", null);
        });

    assertThat(accounts.findByEmail(email).orElseThrow().displayName()).isEqualTo("Asha R.");
    assertThat(login(email, RESET).getStatus()).isEqualTo(200);
    assertThat(login(email, OLD).getStatus()).isEqualTo(401);
  }

  /** A refresh locks its token, not its session, so it can hold a session loaded before a reset. */
  @Test
  void aRefreshThatLoadedItsSessionBeforeAResetDoesNotReviveIt() throws Exception {
    var email = signUp();
    var cookie = perform(loginRequest(email, OLD)).getCookie("snapserve_refresh");
    var token = resetToken(email);
    var familyId =
        jdbc.queryForObject(
            "select family_id from refresh_tokens where token_hash = ?",
            UUID.class,
            SecureTokens.hash(cookie.getValue()));

    new TransactionTemplate(transactionManager)
        .executeWithoutResult(tx -> {
          var family = families.findById(familyId).orElseThrow();
          assertResets(token);
          family.touch(Instant.now());
        });

    assertEnded(cookie);
  }

  private void assertResets(String token) {
    try {
      assertThat(pool.submit(() -> reset(token)).get(20, TimeUnit.SECONDS).getStatus())
          .isEqualTo(204);
    } catch (Exception e) {
      throw new AssertionError(e);
    }
  }

  private static void assertStillWaiting(Future<?> request) {
    assertThatThrownBy(() -> request.get(1, TimeUnit.SECONDS)).isInstanceOf(TimeoutException.class);
  }

  private void assertEnded(Cookie refresh) throws Exception {
    assertThat(perform(post("/api/v1/auth/refresh").cookie(refresh)).getStatus()).isEqualTo(401);
  }

  private String signUp() throws Exception {
    var email = "user-" + UUID.randomUUID() + "@example.com";
    var body =
        """
        {"displayName": "Asha Rao", "email": "%s", "password": "%s", "role": "CUSTOMER"}
        """
            .formatted(email, OLD);
    assertThat(perform(json("/api/v1/auth/register", body)).getStatus()).isEqualTo(201);
    return email;
  }

  private String resetToken(String email) throws Exception {
    perform(json("/api/v1/auth/forgot-password", "{\"email\": \"%s\"}".formatted(email)));
    var link = TOKEN.matcher(TestMail.part(TestMail.await(email, 1), "text/plain"));
    assertThat(link.find()).isTrue();
    return link.group(1);
  }

  private String bearer(String email) throws Exception {
    return "Bearer "
        + JsonPath.<String>read(login(email, OLD).getContentAsString(), "$.accessToken");
  }

  private MockHttpServletResponse login(String email, String password) throws Exception {
    return perform(loginRequest(email, password));
  }

  private static MockHttpServletRequestBuilder loginRequest(String email, String password) {
    return json(
        "/api/v1/auth/login",
        "{\"email\": \"%s\", \"password\": \"%s\"}".formatted(email, password));
  }

  private MockHttpServletResponse reset(String token) throws Exception {
    return perform(
        json(
            "/api/v1/auth/reset-password",
            "{\"token\": \"%s\", \"newPassword\": \"%s\"}".formatted(token, RESET)));
  }

  private MockHttpServletResponse change(String bearer) throws Exception {
    return perform(
        json(
                "/api/v1/me/password",
                "{\"currentPassword\": \"%s\", \"newPassword\": \"%s\"}".formatted(OLD, CHANGED))
            .header(HttpHeaders.AUTHORIZATION, bearer));
  }

  private static MockHttpServletRequestBuilder json(String path, String body) {
    return post(path).contentType(MediaType.APPLICATION_JSON).content(body);
  }

  private MockHttpServletResponse perform(MockHttpServletRequestBuilder request) throws Exception {
    return mockMvc.perform(request).andReturn().getResponse();
  }
}
