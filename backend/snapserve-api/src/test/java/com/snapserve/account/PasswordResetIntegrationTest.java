package com.snapserve.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.snapserve.account.LoginThrottleIntegrationTest.MovableClock;
import com.snapserve.notification.Email;
import com.snapserve.notification.Mailer;
import com.snapserve.support.PostgresTestConfig;
import com.snapserve.support.TestMail;
import jakarta.servlet.http.Cookie;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.regex.Pattern;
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
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Forgotten passwords over HTTP, with mail captured in process and a movable clock. Each test uses
 * its own accounts and client IPs.
 */
@SpringBootTest(properties = "app.public.url=https://snapserve.example/")
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import({
  PostgresTestConfig.class,
  TestMail.class,
  LoginThrottleIntegrationTest.MovableClockConfig.class
})
class PasswordResetIntegrationTest {

  private static final String PASSWORD = "correct horse battery";
  private static final String NEW_PASSWORD = "a brand new passphrase";
  private static final Pattern LINK =
      Pattern.compile("https://snapserve\\.example/reset-password#token=([A-Za-z0-9_-]{43})");
  private static final AtomicInteger NEXT_IP = new AtomicInteger(1);

  @Autowired MockMvc mockMvc;
  @Autowired MovableClock clock;
  @Autowired JdbcTemplate jdbc;
  @Autowired Mailer mailer;
  @Autowired PlatformTransactionManager transactionManager;

  @Test
  void theAnswerIsTheSameWithAndWithoutAnAccount() throws Exception {
    var email = signUp("Asha Rao");

    for (var address : List.of(email, uniqueEmail())) {
      forgot(address, newIp())
          .andExpect(status().isAccepted())
          .andExpect(content().string(""))
          .andExpect(header().doesNotExist(HttpHeaders.SET_COOKIE));
    }
  }

  @Test
  void theEmailLinksToTheConfiguredSiteWhateverTheHostHeaderSays() throws Exception {
    var email = signUp("<b>Asha</b> & Co");

    mockMvc
        .perform(forgotRequest(email, newIp()).header(HttpHeaders.HOST, "evil.example"))
        .andExpect(status().isAccepted());

    var message = TestMail.await(email, 1);
    assertThat(message.getSubject()).isEqualTo("Reset your SnapServe password");
    assertThat(message.getFrom()[0].toString()).contains("no-reply@snapserve.local");
    var text = TestMail.part(message, "text/plain");
    var html = TestMail.part(message, "text/html");
    assertThat(text).containsPattern(LINK).contains("Hi <b>Asha</b> & Co,").doesNotContain("evil");
    assertThat(html)
        .containsPattern(LINK)
        .contains("Hi &lt;b&gt;Asha&lt;/b&gt; &amp; Co,")
        .doesNotContain("<b>Asha")
        .doesNotContain("evil");
  }

  @Test
  void onlyTheHashOfTheTokenIsStored() throws Exception {
    var email = signUp("Asha Rao");

    var token = requestToken(email, 1);

    assertThat(
            jdbc.queryForList(
                """
                select t.token_hash from password_reset_tokens t
                  join accounts a on a.id = t.account_id where a.email = ?
                """,
                String.class,
                email))
        .containsExactly(SecureTokens.hash(token));
  }

  @Test
  void unknownAndSuspendedAccountsGetNoEmail() throws Exception {
    var unknown = uniqueEmail();
    var suspended = signUp("Sam Suspended");
    suspend(suspended);
    var active = signUp("Asha Rao");

    forgot(unknown, newIp()).andExpect(status().isAccepted());
    forgot(suspended, newIp()).andExpect(status().isAccepted());
    // Requests are handled in order, so once this one has arrived the others are done.
    requestToken(active, 1);

    assertThat(TestMail.to(unknown)).isEmpty();
    assertThat(TestMail.to(suspended)).isEmpty();
  }

  @Test
  void resettingSetsThePasswordAndEndsEverySession() throws Exception {
    var email = signUp("Asha Rao");
    var first = sessionCookie(email);
    var second = sessionCookie(email);
    var token = requestToken(email, 1);

    reset(token, NEW_PASSWORD)
        .andExpect(status().isNoContent())
        .andExpect(header().doesNotExist(HttpHeaders.SET_COOKIE));

    for (var cookie : List.of(first, second)) {
      mockMvc
          .perform(post("/api/v1/auth/refresh").cookie(cookie))
          .andExpect(status().isUnauthorized());
    }
    login(email, PASSWORD, newIp()).andExpect(status().isUnauthorized());
    login(email, NEW_PASSWORD, newIp()).andExpect(status().isOk());
  }

  @Test
  void unknownUsedReplacedExpiredAndSuspendedTokensGetTheSameAnswer() throws Exception {
    var used = requestToken(signUp("Used"), 1);
    reset(used, NEW_PASSWORD).andExpect(status().isNoContent());

    var replacedEmail = signUp("Replaced");
    var replaced = requestToken(replacedEmail, 1);
    var current = requestToken(replacedEmail, 2);
    assertThat(current).isNotEqualTo(replaced);

    var expired = requestToken(signUp("Expired"), 1);
    var suspendedEmail = signUp("Suspended later");
    var suspended = requestToken(suspendedEmail, 1);
    suspend(suspendedEmail);

    var answers = new ArrayList<Map<String, Object>>();
    answers.add(invalidLinkAnswer("no-such-token"));
    answers.add(invalidLinkAnswer(used));
    answers.add(invalidLinkAnswer(replaced));
    answers.add(invalidLinkAnswer(suspended));
    clock.advance(Duration.ofMinutes(30));
    answers.add(invalidLinkAnswer(expired));

    assertThat(answers.stream().distinct()).hasSize(1);
    assertThat(answers.getFirst())
        .containsEntry("status", 410)
        .containsEntry("detail", PasswordResetService.INVALID_LINK)
        .doesNotContainKey("fieldErrors");
  }

  @Test
  void aLinkStillWorksJustBeforeItExpires() throws Exception {
    var token = requestToken(signUp("Asha Rao"), 1);

    clock.advance(Duration.ofMinutes(29));

    reset(token, NEW_PASSWORD).andExpect(status().isNoContent());
  }

  @Test
  void concurrentUsesOfOneTokenLetExactlyOneWin() throws Exception {
    var email = signUp("Asha Rao");
    var token = requestToken(email, 1);
    var attempts = 8;
    var pool = Executors.newFixedThreadPool(attempts);
    var statuses = new ArrayList<Integer>();
    var winners = new ArrayList<String>();
    try {
      var start = new CountDownLatch(1);
      var results = new ArrayList<Future<Integer>>();
      for (int i = 0; i < attempts; i++) {
        var password = NEW_PASSWORD + " " + i;
        results.add(
            pool.submit(() -> {
              start.await();
              return reset(token, password).andReturn().getResponse().getStatus();
            }));
      }
      start.countDown();
      for (int i = 0; i < attempts; i++) {
        statuses.add(results.get(i).get(60, TimeUnit.SECONDS));
        if (statuses.get(i) == 204) {
          winners.add(NEW_PASSWORD + " " + i);
        }
      }
    } finally {
      pool.shutdownNow();
    }

    assertThat(statuses).containsOnly(204, 410).filteredOn(code -> code == 204).hasSize(1);
    login(email, winners.getFirst(), newIp()).andExpect(status().isOk());
  }

  @Test
  void theNewPasswordFollowsTheSignUpRulesAndARefusalKeepsTheLink() throws Exception {
    var token = requestToken(signUp("Asha Rao"), 1);

    for (var bad : List.of("", "too short", "é".repeat(37))) {
      reset(token, bad)
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.fieldErrors.newPassword").isNotEmpty());
    }

    reset(token, NEW_PASSWORD).andExpect(status().isNoContent());
  }

  @Test
  void resettingLiftsTheAccountLockoutButNotTheIpOne() throws Exception {
    var email = signUp("Asha Rao");
    var guesser = newIp();
    for (int i = 0; i < 5; i++) {
      login(email, "wrong password", guesser).andExpect(status().isUnauthorized());
    }
    login(email, PASSWORD, newIp()).andExpect(status().isTooManyRequests());

    reset(requestToken(email, 1), NEW_PASSWORD).andExpect(status().isNoContent());

    login(email, NEW_PASSWORD, newIp()).andExpect(status().isOk());
  }

  @Test
  void changingThePasswordCancelsAnOutstandingLink() throws Exception {
    var email = signUp("Asha Rao");
    var token = requestToken(email, 1);
    var bearer =
        "Bearer "
            + JsonPath.<String>read(
                login(email, PASSWORD, newIp()).andReturn().getResponse().getContentAsString(),
                "$.accessToken");

    mockMvc
        .perform(
            post("/api/v1/me/password")
                .header(HttpHeaders.AUTHORIZATION, bearer)
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"currentPassword": "%s", "newPassword": "%s"}
                    """
                        .formatted(PASSWORD, NEW_PASSWORD)))
        .andExpect(status().isOk());

    reset(token, "yet another passphrase").andExpect(status().isGone());
  }

  @Test
  void expiredTokensAreDeletedWhenTheNextLinkIsMade() throws Exception {
    var stale = requestToken(signUp("Stale"), 1);
    clock.advance(Duration.ofMinutes(31));

    requestToken(signUp("Asha Rao"), 1);

    assertThat(
            jdbc.queryForObject(
                "select count(*) from password_reset_tokens where token_hash = ?",
                Integer.class,
                SecureTokens.hash(stale)))
        .isZero();
  }

  @Test
  void requestsAreThrottledPerEmailWhetherOrNotItHasAnAccount() throws Exception {
    for (var email : List.of(signUp("Asha Rao"), uniqueEmail())) {
      for (int i = 0; i < 3; i++) {
        forgot(email, newIp()).andExpect(status().isAccepted());
      }

      forgot(" " + email.toUpperCase(), newIp())
          .andExpect(status().isTooManyRequests())
          .andExpect(header().string("Retry-After", "900"))
          .andExpect(jsonPath("$.detail").value(PasswordResetService.THROTTLED));

      clock.advance(Duration.ofMinutes(15));
      forgot(email, newIp()).andExpect(status().isAccepted());
    }
  }

  @Test
  void requestsAreThrottledPerIp() throws Exception {
    var ip = newIp();
    for (int i = 0; i < 10; i++) {
      forgot(uniqueEmail(), ip).andExpect(status().isAccepted());
    }

    forgot(uniqueEmail(), ip).andExpect(status().isTooManyRequests());
    forgot(uniqueEmail(), newIp()).andExpect(status().isAccepted());
  }

  @Test
  void aMalformedAddressIsAFieldError() throws Exception {
    forgot("not-an-email", newIp())
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.fieldErrors.email").isNotEmpty());
  }

  @Test
  void mailFromARolledBackTransactionIsNeverSent() throws Exception {
    var rolledBack = uniqueEmail();
    var committed = uniqueEmail();
    var transactions = new TransactionTemplate(transactionManager);

    transactions.executeWithoutResult(tx -> {
      mailer.send(plainEmail(rolledBack));
      tx.setRollbackOnly();
    });
    transactions.executeWithoutResult(tx -> {
      mailer.send(plainEmail(committed));
      assertThat(TestMail.to(committed)).isEmpty();
    });

    TestMail.await(committed, 1);
    assertThat(TestMail.to(rolledBack)).isEmpty();
  }

  private static Email plainEmail(String to) {
    return new Email("test", to, "Hello", "Hello", List.of("A test."), null, null);
  }

  private Map<String, Object> invalidLinkAnswer(String token) throws Exception {
    var body =
        reset(token, NEW_PASSWORD)
            .andExpect(status().isGone())
            .andExpect(header().string("Content-Type", "application/problem+json"))
            .andReturn()
            .getResponse()
            .getContentAsString(StandardCharsets.UTF_8);
    Map<String, Object> problem = JsonPath.read(body, "$");
    problem.remove("requestId");
    return problem;
  }

  /** Asks for a link and reads the token out of the {@code nth} email to the address. */
  private String requestToken(String email, int nth) throws Exception {
    forgot(email, newIp()).andExpect(status().isAccepted());
    var link = LINK.matcher(TestMail.part(TestMail.await(email, nth), "text/plain"));
    assertThat(link.find()).isTrue();
    return link.group(1);
  }

  private void suspend(String email) {
    jdbc.update("update accounts set suspended_at = now() where email = ?", email);
  }

  private String signUp(String displayName) throws Exception {
    var email = uniqueEmail();
    mockMvc
        .perform(
            post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"displayName": "%s", "email": "%s", "password": "%s", "role": "CUSTOMER"}
                    """
                        .formatted(displayName, email, PASSWORD)))
        .andExpect(status().isCreated());
    return email;
  }

  private Cookie sessionCookie(String email) throws Exception {
    return login(email, PASSWORD, newIp())
        .andExpect(status().isOk())
        .andReturn()
        .getResponse()
        .getCookie("snapserve_refresh");
  }

  private ResultActions login(String email, String password, String ip) throws Exception {
    return mockMvc.perform(
        from(post("/api/v1/auth/login"), ip)
            .contentType(MediaType.APPLICATION_JSON)
            .content(
                """
                {"email": "%s", "password": "%s"}
                """
                    .formatted(email, password)));
  }

  private ResultActions forgot(String email, String ip) throws Exception {
    return mockMvc.perform(forgotRequest(email, ip));
  }

  private static MockHttpServletRequestBuilder forgotRequest(String email, String ip) {
    return from(post("/api/v1/auth/forgot-password"), ip)
        .contentType(MediaType.APPLICATION_JSON)
        .content("{\"email\": \"%s\"}".formatted(email));
  }

  private static MockHttpServletRequestBuilder from(
      MockHttpServletRequestBuilder request, String ip) {
    return request.with(servletRequest -> {
      servletRequest.setRemoteAddr(ip);
      return servletRequest;
    });
  }

  private ResultActions reset(String token, String password) throws Exception {
    return mockMvc.perform(
        post("/api/v1/auth/reset-password")
            .contentType(MediaType.APPLICATION_JSON)
            .content(
                """
                {"token": "%s", "newPassword": "%s"}
                """
                    .formatted(token, password)));
  }

  private static String newIp() {
    var n = NEXT_IP.getAndIncrement();
    return "10.2." + n / 250 + "." + n % 250;
  }

  private static String uniqueEmail() {
    return "user-" + UUID.randomUUID() + "@example.com";
  }
}
