package com.snapserve.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.snapserve.support.PostgresTestConfig;
import jakarta.servlet.http.Cookie;
import java.time.Instant;
import java.util.UUID;
import java.util.regex.Pattern;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;

/**
 * Every auth endpoint over HTTP against a real Postgres: success, invalid input and auth failures.
 * Each test signs up its own accounts with unique emails, so tests stay independent.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(PostgresTestConfig.class)
class AuthIntegrationTest {

  private static final String PROBLEM_JSON = "application/problem+json";
  private static final String COOKIE = "snapserve_refresh";
  private static final String PASSWORD = "correct horse battery";
  private static final Pattern COOKIE_VALUE = Pattern.compile(COOKIE + "=([^;]*)");

  @Autowired MockMvc mockMvc;
  @Autowired JdbcTemplate jdbc;
  @Autowired JwtDecoder jwtDecoder;
  @Autowired JwtEncoder jwtEncoder;

  @Nested
  class Register {

    @Test
    void customerSignUpCreatesAccountProfileAndSession() throws Exception {
      var email = uniqueEmail();
      var result =
          register("Asha Rao", email, PASSWORD, "CUSTOMER")
              .andExpect(status().isCreated())
              .andExpect(jsonPath("$.tokenType").value("Bearer"))
              .andExpect(jsonPath("$.expiresIn").value(900))
              .andExpect(jsonPath("$.account.displayName").value("Asha Rao"))
              .andExpect(jsonPath("$.account.email").value(email))
              .andExpect(jsonPath("$.account.role").value("CUSTOMER"))
              .andExpect(jsonPath("$.account.id").isNotEmpty())
              .andExpect(jsonPath("$.account.createdAt").isNotEmpty())
              .andExpect(jsonPath("$.account.passwordHash").doesNotExist())
              .andReturn();

      var id = UUID.fromString(JsonPath.read(body(result), "$.account.id"));
      assertThat(count("customer_profiles", id)).isOne();
      assertThat(count("provider_profiles", id)).isZero();
      assertRefreshCookie(result);
      var hash =
          jdbc.queryForObject("SELECT password_hash FROM accounts WHERE id = ?", String.class, id);
      assertThat(hash).startsWith("$2").doesNotContain(PASSWORD);
    }

    @Test
    void proSignUpCreatesAProviderProfile() throws Exception {
      var result =
          register("Ravi Kumar", uniqueEmail(), PASSWORD, "PROVIDER")
              .andExpect(status().isCreated())
              .andExpect(jsonPath("$.account.role").value("PROVIDER"))
              .andReturn();

      var id = UUID.fromString(JsonPath.read(body(result), "$.account.id"));
      assertThat(count("provider_profiles", id)).isOne();
      assertThat(count("customer_profiles", id)).isZero();
    }

    @Test
    void accessTokenCarriesAccountIdAndRole() throws Exception {
      var result = register("Asha", uniqueEmail(), PASSWORD, "PROVIDER").andReturn();
      var jwt = jwtDecoder.decode(JsonPath.read(body(result), "$.accessToken"));

      assertThat(jwt.getSubject()).isEqualTo(JsonPath.read(body(result), "$.account.id"));
      assertThat(jwt.getClaimAsString("role")).isEqualTo("PROVIDER");
      assertThat(jwt.getHeaders()).containsEntry("alg", "HS512");
      assertThat(jwt.getExpiresAt())
          .isBetween(Instant.now().plusSeconds(890), Instant.now().plusSeconds(901));
    }

    @Test
    void emailIsNormalizedAndUniqueIgnoringCase() throws Exception {
      var local = "Mixed.Case-" + UUID.randomUUID();
      register("First", "  " + local + "@Example.COM ", PASSWORD, "CUSTOMER")
          .andExpect(status().isCreated())
          .andExpect(jsonPath("$.account.email").value(local.toLowerCase() + "@example.com"));

      for (var variant :
          new String[] {local + "@example.com", local.toUpperCase() + "@EXAMPLE.COM"}) {
        assertProblem(register("Second", variant, PASSWORD, "PROVIDER"), 409)
            .andExpect(
                jsonPath("$.fieldErrors.email").value("An account with this email already exists"));
      }
    }

    @Test
    void invalidInputIsReportedPerField() throws Exception {
      assertProblem(register(" ", "not-an-email", "short", "CUSTOMER"), 400)
          .andExpect(jsonPath("$.fieldErrors.displayName").value("Enter your name"))
          .andExpect(jsonPath("$.fieldErrors.email").value("Enter a valid email address"))
          .andExpect(jsonPath("$.fieldErrors.password").value("Use at least 10 characters"));
    }

    @Test
    void passwordOverSeventyTwoBytesIsRejected() throws Exception {
      // 37 two-byte characters: 37 characters but 74 bytes.
      assertProblem(register("Asha", uniqueEmail(), "é".repeat(37), "CUSTOMER"), 400)
          .andExpect(
              jsonPath("$.fieldErrors.password")
                  .value("Use a shorter password (at most 72 bytes)"));
      register("Asha", uniqueEmail(), "é".repeat(36), "CUSTOMER").andExpect(status().isCreated());
    }

    @Test
    void missingFieldsAreReported() throws Exception {
      assertProblem(postJson("/api/v1/auth/register", "{}"), 400)
          .andExpect(jsonPath("$.fieldErrors.displayName").isNotEmpty())
          .andExpect(jsonPath("$.fieldErrors.email").isNotEmpty())
          .andExpect(jsonPath("$.fieldErrors.password").isNotEmpty())
          .andExpect(jsonPath("$.fieldErrors.role").value("Choose customer or pro"));
    }

    @Test
    void adminCannotBeRegistered() throws Exception {
      var email = uniqueEmail();
      assertProblem(register("Mallory", email, PASSWORD, "ADMIN"), 400)
          .andExpect(jsonPath("$.fieldErrors.role").value("Must be one of: CUSTOMER, PROVIDER"));
      assertThat(
              jdbc.queryForObject(
                  "SELECT count(*) FROM accounts WHERE lower(email) = ?", Integer.class, email))
          .isZero();
    }

    @Test
    void malformedJsonIsProblem400() throws Exception {
      assertProblem(postJson("/api/v1/auth/register", "{not json"), 400);
    }
  }

  @Nested
  class Login {

    @Test
    void correctCredentialsStartASession() throws Exception {
      var email = uniqueEmail();
      register("Asha", email, PASSWORD, "CUSTOMER");

      var result =
          login(email.toUpperCase(), PASSWORD)
              .andExpect(status().isOk())
              .andExpect(jsonPath("$.account.email").value(email))
              .andExpect(jsonPath("$.account.role").value("CUSTOMER"))
              .andReturn();
      assertRefreshCookie(result);

      mockMvc
          .perform(get("/api/v1/me").header(HttpHeaders.AUTHORIZATION, bearer(result)))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.email").value(email));
    }

    @Test
    void wrongPasswordAndUnknownEmailGetTheSameAnswer() throws Exception {
      var email = uniqueEmail();
      register("Asha", email, PASSWORD, "CUSTOMER");

      var wrongPassword = body(assertProblem(login(email, "wrong password!"), 401).andReturn());
      var unknownEmail = body(assertProblem(login(uniqueEmail(), PASSWORD), 401).andReturn());

      assertThat((String) JsonPath.read(wrongPassword, "$.detail"))
          .isEqualTo("Email or password is incorrect")
          .isEqualTo(JsonPath.read(unknownEmail, "$.detail"));
      assertThat((String) JsonPath.read(wrongPassword, "$.title"))
          .isEqualTo(JsonPath.read(unknownEmail, "$.title"));
    }

    @Test
    void failedLoginSetsNoCookie() throws Exception {
      login(uniqueEmail(), PASSWORD).andExpect(header().doesNotExist(HttpHeaders.SET_COOKIE));
    }

    @Test
    void overlongPasswordIsJustWrong() throws Exception {
      var email = uniqueEmail();
      register("Asha", email, PASSWORD, "CUSTOMER");
      assertProblem(login(email, "x".repeat(100)), 401)
          .andExpect(jsonPath("$.detail").value("Email or password is incorrect"));
    }

    @Test
    void suspendedAccountCannotLogIn() throws Exception {
      var email = uniqueEmail();
      register("Asha", email, PASSWORD, "PROVIDER");
      jdbc.update("UPDATE accounts SET suspended_at = now() WHERE email = ?", email);

      assertProblem(login(email, PASSWORD), 403)
          .andExpect(jsonPath("$.detail").value(AuthService.SUSPENDED))
          .andExpect(header().doesNotExist(HttpHeaders.SET_COOKIE));
      // The suspension is only revealed to someone who knows the password.
      assertProblem(login(email, "wrong password!"), 401);
    }

    @Test
    void blankFieldsAreReported() throws Exception {
      assertProblem(login("", ""), 400)
          .andExpect(jsonPath("$.fieldErrors.email").value("Enter your email address"))
          .andExpect(jsonPath("$.fieldErrors.password").value("Enter your password"));
    }
  }

  @Nested
  class Refresh {

    @Test
    void rotatesTheRefreshToken() throws Exception {
      var signup = register("Asha", uniqueEmail(), PASSWORD, "CUSTOMER").andReturn();
      var first = refreshToken(signup);

      var refreshed =
          refresh(first)
              .andExpect(status().isOk())
              .andExpect(jsonPath("$.account.role").value("CUSTOMER"))
              .andExpect(jsonPath("$.accessToken").isNotEmpty())
              .andReturn();
      var second = refreshToken(refreshed);
      assertRefreshCookie(refreshed);

      assertThat(second).isNotEqualTo(first);
      assertThat(
              jdbc.queryForObject(
                  "SELECT rotated_at IS NOT NULL AND replaced_by_id IS NOT NULL FROM refresh_tokens WHERE token_hash = ?",
                  Boolean.class,
                  SecureTokens.hash(first)))
          .isTrue();
      mockMvc
          .perform(get("/api/v1/me").header(HttpHeaders.AUTHORIZATION, bearer(refreshed)))
          .andExpect(status().isOk());
      refresh(second).andExpect(status().isOk());
    }

    @Test
    void tokensAreStoredOnlyAsHashes() throws Exception {
      var token = refreshToken(register("Asha", uniqueEmail(), PASSWORD, "CUSTOMER").andReturn());
      assertThat(token).hasSize(43);
      assertThat(
              jdbc.queryForObject(
                  "SELECT count(*) FROM refresh_tokens WHERE token_hash = ?", Integer.class, token))
          .isZero();
      assertThat(
              jdbc.queryForObject(
                  "SELECT count(*) FROM refresh_tokens WHERE token_hash = ?",
                  Integer.class,
                  SecureTokens.hash(token)))
          .isOne();
    }

    @Test
    void reusingARotatedTokenRevokesTheWholeFamily() throws Exception {
      var first = refreshToken(register("Asha", uniqueEmail(), PASSWORD, "CUSTOMER").andReturn());
      var second = refreshToken(refresh(first).andReturn());

      assertProblem(refresh(first), 401).andExpect(clearsCookie());
      assertThat(
              jdbc.queryForObject(
                  """
                  SELECT f.revoked_reason FROM refresh_token_families f
                  JOIN refresh_tokens t ON t.family_id = f.id WHERE t.token_hash = ?
                  """,
                  String.class,
                  SecureTokens.hash(first)))
          .isEqualTo("REUSE_DETECTED");
      // The legitimate holder's newer token is dead too.
      assertProblem(refresh(second), 401);
    }

    @Test
    void logoutAfterReuseKeepsTheReuseReason() throws Exception {
      var first = refreshToken(register("Asha", uniqueEmail(), PASSWORD, "CUSTOMER").andReturn());
      var second = refreshToken(refresh(first).andReturn());
      refresh(first);

      mockMvc
          .perform(post("/api/v1/auth/logout").cookie(new Cookie(COOKIE, second)))
          .andExpect(status().isNoContent());
      assertThat(revokedReason(second)).isEqualTo("REUSE_DETECTED");
    }

    @Test
    void clientAddressIgnoresForwardedHeadersByDefault() throws Exception {
      var result =
          mockMvc
              .perform(
                  post("/api/v1/auth/register")
                      .header("X-Forwarded-For", "203.0.113.9")
                      .contentType(MediaType.APPLICATION_JSON)
                      .content(
                          """
                          {"displayName": "Asha", "email": "%s", "password": "%s", "role": "CUSTOMER"}
                          """
                              .formatted(uniqueEmail(), PASSWORD)))
              .andExpect(status().isCreated())
              .andReturn();
      assertThat(
              jdbc.queryForObject(
                  """
                  SELECT f.ip_address FROM refresh_token_families f
                  JOIN refresh_tokens t ON t.family_id = f.id WHERE t.token_hash = ?
                  """,
                  String.class,
                  SecureTokens.hash(refreshToken(result))))
          .isEqualTo("127.0.0.1");
    }

    @Test
    void reuseRevokesOnlyThatFamily() throws Exception {
      var email = uniqueEmail();
      var phone = refreshToken(register("Asha", email, PASSWORD, "CUSTOMER").andReturn());
      var laptop = refreshToken(login(email, PASSWORD).andReturn());

      refresh(phone);
      refresh(phone).andExpect(status().isUnauthorized());

      refresh(laptop).andExpect(status().isOk());
    }

    @Test
    void missingCookieIsProblem401() throws Exception {
      assertProblem(mockMvc.perform(post("/api/v1/auth/refresh")), 401)
          .andExpect(jsonPath("$.detail").value(AuthService.SESSION_ENDED));
    }

    @Test
    void unknownTokenIsProblem401() throws Exception {
      assertProblem(refresh("not-a-real-token"), 401).andExpect(clearsCookie());
    }

    @Test
    void expiredTokenIsProblem401() throws Exception {
      var token = refreshToken(register("Asha", uniqueEmail(), PASSWORD, "CUSTOMER").andReturn());
      jdbc.update(
          """
          UPDATE refresh_tokens SET issued_at = now() - interval '15 days',
              expires_at = now() - interval '1 day'
          WHERE token_hash = ?
          """,
          SecureTokens.hash(token));

      assertProblem(refresh(token), 401);
    }

    @Test
    void suspendedAccountCannotRefresh() throws Exception {
      var email = uniqueEmail();
      var token = refreshToken(register("Asha", email, PASSWORD, "PROVIDER").andReturn());
      jdbc.update("UPDATE accounts SET suspended_at = now() WHERE email = ?", email);

      assertProblem(refresh(token), 401);
      assertThat(
              jdbc.queryForObject(
                  """
                  SELECT f.revoked_reason FROM refresh_token_families f
                  JOIN refresh_tokens t ON t.family_id = f.id WHERE t.token_hash = ?
                  """,
                  String.class,
                  SecureTokens.hash(token)))
          .isEqualTo("ACCOUNT_SUSPENDED");
    }
  }

  @Nested
  class Logout {

    @Test
    void revokesTheSessionAndClearsTheCookie() throws Exception {
      var token = refreshToken(register("Asha", uniqueEmail(), PASSWORD, "CUSTOMER").andReturn());

      mockMvc
          .perform(post("/api/v1/auth/logout").cookie(new Cookie(COOKIE, token)))
          .andExpect(status().isNoContent())
          .andExpect(clearsCookie());

      assertProblem(refresh(token), 401);
      assertThat(
              jdbc.queryForObject(
                  """
                  SELECT f.revoked_reason FROM refresh_token_families f
                  JOIN refresh_tokens t ON t.family_id = f.id WHERE t.token_hash = ?
                  """,
                  String.class,
                  SecureTokens.hash(token)))
          .isEqualTo("LOGOUT");
    }

    @Test
    void endsOnlyThisDevicesSession() throws Exception {
      var email = uniqueEmail();
      var phone = refreshToken(register("Asha", email, PASSWORD, "CUSTOMER").andReturn());
      var laptop = refreshToken(login(email, PASSWORD).andReturn());

      mockMvc.perform(post("/api/v1/auth/logout").cookie(new Cookie(COOKIE, phone)));

      refresh(laptop).andExpect(status().isOk());
    }

    @Test
    void isIdempotent() throws Exception {
      var token = refreshToken(register("Asha", uniqueEmail(), PASSWORD, "CUSTOMER").andReturn());

      for (int i = 0; i < 2; i++) {
        mockMvc
            .perform(post("/api/v1/auth/logout").cookie(new Cookie(COOKIE, token)))
            .andExpect(status().isNoContent());
      }
      mockMvc
          .perform(post("/api/v1/auth/logout"))
          .andExpect(status().isNoContent())
          .andExpect(clearsCookie());
    }
  }

  /**
   * The SPA may still hold an expired access token when it refreshes or logs out. Auth endpoints
   * must ignore the Authorization header entirely, or the session could never be renewed or ended.
   */
  @Nested
  class StaleBearerOnAuthEndpoints {

    @Test
    void refreshSucceedsWithAnExpiredOrGarbageBearer() throws Exception {
      var signup = register("Asha", uniqueEmail(), PASSWORD, "CUSTOMER").andReturn();
      var token = refreshToken(signup);

      for (var stale : new String[] {expiredBearer(signup), "Bearer garbage"}) {
        var result =
            mockMvc
                .perform(
                    post("/api/v1/auth/refresh")
                        .header(HttpHeaders.AUTHORIZATION, stale)
                        .cookie(new Cookie(COOKIE, token)))
                .andExpect(status().isOk())
                .andReturn();
        token = refreshToken(result);
      }
    }

    @Test
    void logoutRevokesWithAnExpiredOrGarbageBearer() throws Exception {
      for (var garbage : new boolean[] {false, true}) {
        var signup = register("Asha", uniqueEmail(), PASSWORD, "CUSTOMER").andReturn();
        var token = refreshToken(signup);
        var stale = garbage ? "Bearer garbage" : expiredBearer(signup);

        mockMvc
            .perform(
                post("/api/v1/auth/logout")
                    .header(HttpHeaders.AUTHORIZATION, stale)
                    .cookie(new Cookie(COOKIE, token)))
            .andExpect(status().isNoContent())
            .andExpect(clearsCookie());
        assertThat(revokedReason(token)).isEqualTo("LOGOUT");
      }
    }

    @Test
    void loginAndRegisterIgnoreAStaleBearer() throws Exception {
      var email = uniqueEmail();
      mockMvc
          .perform(
              post("/api/v1/auth/register")
                  .header(HttpHeaders.AUTHORIZATION, "Bearer garbage")
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      """
                      {"displayName": "Asha", "email": "%s", "password": "%s", "role": "CUSTOMER"}
                      """
                          .formatted(email, PASSWORD)))
          .andExpect(status().isCreated());
      mockMvc
          .perform(
              post("/api/v1/auth/login")
                  .header(HttpHeaders.AUTHORIZATION, "Bearer garbage")
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(
                      """
                      {"email": "%s", "password": "%s"}
                      """
                          .formatted(email, PASSWORD)))
          .andExpect(status().isOk());
    }

    @Test
    void otherEndpointsStillRejectAnExpiredBearer() throws Exception {
      var signup = register("Asha", uniqueEmail(), PASSWORD, "CUSTOMER").andReturn();
      assertProblem(
          mockMvc.perform(
              get("/api/v1/me").header(HttpHeaders.AUTHORIZATION, expiredBearer(signup))),
          401);
    }
  }

  @Nested
  class Me {

    @Test
    void returnsTheSignedInAccount() throws Exception {
      var email = uniqueEmail();
      var signup = register("Ravi Kumar", email, PASSWORD, "PROVIDER").andReturn();

      mockMvc
          .perform(get("/api/v1/me").header(HttpHeaders.AUTHORIZATION, bearer(signup)))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.id").value((String) JsonPath.read(body(signup), "$.account.id")))
          .andExpect(jsonPath("$.email").value(email))
          .andExpect(jsonPath("$.displayName").value("Ravi Kumar"))
          .andExpect(jsonPath("$.role").value("PROVIDER"));
    }

    @Test
    void requiresAnAccessToken() throws Exception {
      assertProblem(mockMvc.perform(get("/api/v1/me")), 401);
      assertProblem(
          mockMvc.perform(get("/api/v1/me").header(HttpHeaders.AUTHORIZATION, "Bearer nope")), 401);
    }

    @Test
    void refreshCookieIsNotAnAccessToken() throws Exception {
      var token = refreshToken(register("Asha", uniqueEmail(), PASSWORD, "CUSTOMER").andReturn());
      assertProblem(mockMvc.perform(get("/api/v1/me").cookie(new Cookie(COOKIE, token))), 401);
    }

    @Test
    void signedTokenWithANonAccountSubjectIsProblem401() throws Exception {
      var now = Instant.now();
      var claims =
          JwtClaimsSet.builder()
              .subject("not-a-uuid")
              .issuedAt(now)
              .expiresAt(now.plusSeconds(60))
              .claim("role", "CUSTOMER")
              .build();
      assertProblem(
              mockMvc.perform(
                  get("/api/v1/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + encode(claims))),
              401)
          .andExpect(jsonPath("$.detail").value("Authentication is required"));
    }

    @Test
    void suspendedAccountIsForbidden() throws Exception {
      var email = uniqueEmail();
      var signup = register("Asha", email, PASSWORD, "CUSTOMER").andReturn();
      jdbc.update("UPDATE accounts SET suspended_at = now() WHERE email = ?", email);

      assertProblem(
          mockMvc.perform(get("/api/v1/me").header(HttpHeaders.AUTHORIZATION, bearer(signup))),
          403);
    }
  }

  // --- helpers --------------------------------------------------------------------------------

  private ResultActions register(String name, String email, String password, String role)
      throws Exception {
    return postJson(
        "/api/v1/auth/register",
        """
        {"displayName": %s, "email": %s, "password": %s, "role": %s}
        """
            .formatted(json(name), json(email), json(password), json(role)));
  }

  private ResultActions login(String email, String password) throws Exception {
    return postJson(
        "/api/v1/auth/login",
        """
        {"email": %s, "password": %s}
        """
            .formatted(json(email), json(password)));
  }

  private ResultActions refresh(String token) throws Exception {
    return mockMvc.perform(post("/api/v1/auth/refresh").cookie(new Cookie(COOKIE, token)));
  }

  private ResultActions postJson(String path, String body) throws Exception {
    return mockMvc.perform(post(path).contentType(MediaType.APPLICATION_JSON).content(body));
  }

  private ResultActions assertProblem(ResultActions actions, int status) throws Exception {
    return actions
        .andExpect(status().is(status))
        .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON))
        .andExpect(jsonPath("$.status").value(status))
        .andExpect(jsonPath("$.detail").isNotEmpty())
        .andExpect(jsonPath("$.instance").isNotEmpty());
  }

  private static void assertRefreshCookie(MvcResult result) {
    var setCookie = result.getResponse().getHeader(HttpHeaders.SET_COOKIE);
    assertThat(setCookie)
        .startsWith(COOKIE + "=")
        .contains("Path=/api/v1/auth")
        .contains("Max-Age=1209600")
        .contains("Secure")
        .contains("HttpOnly")
        .contains("SameSite=Strict");
  }

  private static org.springframework.test.web.servlet.ResultMatcher clearsCookie() {
    return result ->
        assertThat(result.getResponse().getHeader(HttpHeaders.SET_COOKIE))
            .startsWith(COOKIE + "=;")
            .contains("Max-Age=0")
            .contains("Path=/api/v1/auth")
            .contains("HttpOnly")
            .contains("Secure")
            .contains("SameSite=Strict");
  }

  private static String refreshToken(MvcResult result) {
    var matcher = COOKIE_VALUE.matcher(result.getResponse().getHeader(HttpHeaders.SET_COOKIE));
    assertThat(matcher.find()).isTrue();
    return matcher.group(1);
  }

  private static String bearer(MvcResult result) throws Exception {
    return "Bearer " + JsonPath.read(body(result), "$.accessToken");
  }

  private static String body(MvcResult result) throws Exception {
    return result.getResponse().getContentAsString();
  }

  private String revokedReason(String rawToken) {
    return jdbc.queryForObject(
        """
        SELECT f.revoked_reason FROM refresh_token_families f
        JOIN refresh_tokens t ON t.family_id = f.id WHERE t.token_hash = ?
        """,
        String.class,
        SecureTokens.hash(rawToken));
  }

  /** A correctly signed access token for the signed-up account that expired a minute ago. */
  private String expiredBearer(MvcResult signup) throws Exception {
    var past = Instant.now().minusSeconds(3600);
    var claims =
        JwtClaimsSet.builder()
            .subject(JsonPath.read(body(signup), "$.account.id"))
            .issuedAt(past)
            .expiresAt(Instant.now().minusSeconds(60))
            .claim("role", "CUSTOMER")
            .build();
    return "Bearer " + encode(claims);
  }

  private String encode(JwtClaimsSet claims) {
    var header = JwsHeader.with(MacAlgorithm.HS512).build();
    return jwtEncoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
  }

  private int count(String table, UUID accountId) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM " + table + " WHERE account_id = ?", Integer.class, accountId);
  }

  private static String uniqueEmail() {
    return "user-" + UUID.randomUUID() + "@example.com";
  }

  private static String json(String value) {
    return "\"" + value.replace("\\", "\\\\").replace("\"", "\\\"") + "\"";
  }
}
