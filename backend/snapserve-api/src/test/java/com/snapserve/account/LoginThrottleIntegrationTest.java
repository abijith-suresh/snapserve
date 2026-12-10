package com.snapserve.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.snapserve.support.PostgresTestConfig;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * Failed-login throttling over HTTP: limits per account and per IP, the lockout answer, reset on
 * success and expiry, driven by a movable clock. Limits: 3 per account, 5 per IP, 10 minute window
 * and lockout. Each test uses its own accounts and client IP so tests stay independent.
 */
@SpringBootTest(
    properties = {
      "app.auth.login-throttle.max-failures-per-account=3",
      "app.auth.login-throttle.max-failures-per-ip=5",
      "app.auth.login-throttle.window=10m",
      "app.auth.login-throttle.lockout=10m"
    })
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import({PostgresTestConfig.class, LoginThrottleIntegrationTest.MovableClockConfig.class})
class LoginThrottleIntegrationTest {

  private static final String PASSWORD = "correct horse battery";
  private static final AtomicInteger NEXT_IP = new AtomicInteger(1);

  @TestConfiguration(proxyBeanMethods = false)
  static class MovableClockConfig {
    @Bean
    @Primary
    MovableClock movableClock() {
      return new MovableClock();
    }
  }

  /** A clock that only moves when a test says so. */
  static class MovableClock extends Clock {
    private volatile Instant now = Instant.parse("2030-01-01T00:00:00Z");

    void advance(Duration by) {
      now = now.plus(by);
    }

    @Override
    public Instant instant() {
      return now;
    }

    @Override
    public ZoneId getZone() {
      return ZoneOffset.UTC;
    }

    @Override
    public Clock withZone(ZoneId zone) {
      return this;
    }
  }

  @Autowired MockMvc mockMvc;
  @Autowired MovableClock clock;

  @Test
  void accountIsLockedAfterTheLimitEvenWithTheCorrectPassword() throws Exception {
    var email = signUp();
    var ip = newIp();
    for (int i = 0; i < 3; i++) {
      login(email, "wrong password", ip).andExpect(status().isUnauthorized());
    }

    login(email, PASSWORD, ip)
        .andExpect(status().isTooManyRequests())
        .andExpect(header().string("Retry-After", "600"))
        .andExpect(header().string("Content-Type", "application/problem+json"))
        .andExpect(jsonPath("$.status").value(429))
        .andExpect(jsonPath("$.requestId").isNotEmpty());

    // The lock follows the account, not the address.
    login(email, PASSWORD, newIp()).andExpect(status().isTooManyRequests());
  }

  @Test
  void retryAfterShrinksAsTimePasses() throws Exception {
    var email = signUp();
    var ip = newIp();
    for (int i = 0; i < 3; i++) {
      login(email, "wrong password", ip);
    }
    clock.advance(Duration.ofMinutes(4));

    login(email, PASSWORD, ip)
        .andExpect(status().isTooManyRequests())
        .andExpect(header().string("Retry-After", "360"));
  }

  @Test
  void lockoutEndsWhenTheWindowPasses() throws Exception {
    var email = signUp();
    var ip = newIp();
    for (int i = 0; i < 3; i++) {
      login(email, "wrong password", ip);
    }
    login(email, PASSWORD, ip).andExpect(status().isTooManyRequests());

    clock.advance(Duration.ofMinutes(10));

    login(email, PASSWORD, ip).andExpect(status().isOk());
  }

  @Test
  void failuresOutsideTheWindowDoNotCount() throws Exception {
    var email = signUp();
    var ip = newIp();
    login(email, "wrong password", ip);
    login(email, "wrong password", ip);
    clock.advance(Duration.ofMinutes(11));
    login(email, "wrong password", ip).andExpect(status().isUnauthorized());
    login(email, "wrong password", ip).andExpect(status().isUnauthorized());

    login(email, PASSWORD, ip).andExpect(status().isOk());
  }

  @Test
  void successfulLoginResetsTheAccountCounter() throws Exception {
    var email = signUp();
    var ip = newIp();
    login(email, "wrong password", ip);
    login(email, "wrong password", ip);
    login(email, PASSWORD, ip).andExpect(status().isOk());

    // Two more failures would have tripped the limit had the first two still counted.
    login(email, "wrong password", ip).andExpect(status().isUnauthorized());
    login(email, "wrong password", ip).andExpect(status().isUnauthorized());
    login(email, PASSWORD, ip).andExpect(status().isOk());
  }

  @Test
  void ipLimitAppliesAcrossAccounts() throws Exception {
    var ip = newIp();
    for (int i = 0; i < 5; i++) {
      // A different account each time, so no account limit is reached.
      login(uniqueEmail(), "wrong password", ip).andExpect(status().isUnauthorized());
    }
    var email = signUp();

    login(email, PASSWORD, ip)
        .andExpect(status().isTooManyRequests())
        .andExpect(header().string("Retry-After", "600"));
    login(email, PASSWORD, newIp()).andExpect(status().isOk());
  }

  @Test
  void unknownEmailsAreCountedAndAnswerLikeKnownOnes() throws Exception {
    var email = uniqueEmail();
    var ip = newIp();
    for (int i = 0; i < 3; i++) {
      login(email, "wrong password", ip).andExpect(status().isUnauthorized());
    }

    login(email, "wrong password", ip)
        .andExpect(status().isTooManyRequests())
        .andExpect(header().string("Retry-After", "600"))
        .andExpect(jsonPath("$.detail").value(LoginThrottle.MESSAGE));
  }

  @Test
  void emailCaseAndPaddingShareOneCounter() throws Exception {
    var email = signUp();
    var ip = newIp();
    login(email.toUpperCase(), "wrong password", ip);
    login(" " + email, "wrong password", ip);
    login(email, "wrong password", ip);

    login(email, PASSWORD, ip).andExpect(status().isTooManyRequests());
  }

  @Test
  void concurrentBadLoginsOnOneAccountNeverExceedTheLimit() throws Exception {
    var email = signUp();

    // Distinct IPs, so only the account limit is in play.
    var statuses = concurrently(50, i -> login(email, "wrong password", newIp()));

    assertThat(statuses.stream().filter(code -> code == 401)).hasSize(3);
    assertThat(statuses.stream().filter(code -> code == 429)).hasSize(47);
  }

  @Test
  void concurrentBadLoginsFromOneIpNeverExceedTheLimit() throws Exception {
    var ip = newIp();

    // Distinct accounts, so only the IP limit is in play.
    var statuses = concurrently(50, i -> login(uniqueEmail(), "wrong password", ip));

    assertThat(statuses.stream().filter(code -> code == 401)).hasSize(5);
    assertThat(statuses.stream().filter(code -> code == 429)).hasSize(45);
  }

  private interface Attempt {
    ResultActions run(int index) throws Exception;
  }

  /** Fires {@code count} attempts at the same instant and returns their status codes. */
  private List<Integer> concurrently(int count, Attempt attempt) throws Exception {
    var pool = Executors.newFixedThreadPool(count);
    try {
      var start = new CountDownLatch(1);
      var results = new ArrayList<Future<Integer>>();
      for (int i = 0; i < count; i++) {
        var index = i;
        results.add(
            pool.submit(() -> {
              start.await();
              return attempt.run(index).andReturn().getResponse().getStatus();
            }));
      }
      start.countDown();
      var statuses = new ArrayList<Integer>();
      for (var result : results) {
        statuses.add(result.get(60, TimeUnit.SECONDS));
      }
      return statuses;
    } finally {
      pool.shutdownNow();
    }
  }

  private String signUp() throws Exception {
    var email = uniqueEmail();
    mockMvc
        .perform(
            post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"displayName": "Asha Rao", "email": "%s", "password": "%s", "role": "CUSTOMER"}
                    """
                        .formatted(email, PASSWORD)))
        .andExpect(status().isCreated());
    return email;
  }

  private ResultActions login(String email, String password, String ip) throws Exception {
    return mockMvc.perform(
        post("/api/v1/auth/login")
            .contentType(MediaType.APPLICATION_JSON)
            .content(
                """
                {"email": "%s", "password": "%s"}
                """
                    .formatted(email, password))
            .with(request -> {
              request.setRemoteAddr(ip);
              return request;
            }));
  }

  private static String newIp() {
    return "10.1.0." + NEXT_IP.getAndIncrement();
  }

  private static String uniqueEmail() {
    return "user-" + UUID.randomUUID() + "@example.com";
  }
}
