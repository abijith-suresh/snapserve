package com.snapserve;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.options;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.nimbusds.jose.jwk.source.ImmutableSecret;
import com.snapserve.shared.security.JwtProperties;
import com.snapserve.support.PostgresTestConfig;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(PostgresTestConfig.class)
@ExtendWith(OutputCaptureExtension.class)
class ProblemJsonIntegrationTest {

  private static final String PROBLEM_JSON = "application/problem+json";

  @Autowired MockMvc mockMvc;
  @Autowired JwtProperties jwtProperties;

  @Test
  void unknownPathIsProblem404() throws Exception {
    assertProblem(
        mockMvc.perform(get("/api/v1/nothing-here").header("Authorization", bearer("CUSTOMER"))),
        404,
        "/api/v1/nothing-here");
  }

  @Test
  void wrongMethodIsProblem405() throws Exception {
    assertProblem(
        mockMvc.perform(post("/api/v1/test/ok").header("Authorization", bearer("CUSTOMER"))),
        405,
        "/api/v1/test/ok");
  }

  @Test
  void missingTokenIsProblem401() throws Exception {
    assertProblem(mockMvc.perform(get("/api/v1/test/ok")), 401, "/api/v1/test/ok");
  }

  @Test
  void invalidTokenIsProblem401() throws Exception {
    assertProblem(
        mockMvc.perform(get("/api/v1/test/ok").header("Authorization", "Bearer not-a-jwt")),
        401,
        "/api/v1/test/ok");
  }

  @Test
  void wrongRoleIsProblem403() throws Exception {
    assertProblem(
        mockMvc.perform(
            get("/api/v1/test/provider-only").header("Authorization", bearer("CUSTOMER"))),
        403,
        "/api/v1/test/provider-only");
  }

  @Test
  void rightRoleSucceeds() throws Exception {
    mockMvc
        .perform(get("/api/v1/test/provider-only").header("Authorization", bearer("PROVIDER")))
        .andExpect(status().isOk());
  }

  @Test
  void validationFailureIsProblem400WithFieldErrors() throws Exception {
    assertProblem(
            mockMvc.perform(
                post("/api/v1/test/validated")
                    .header("Authorization", bearer("CUSTOMER"))
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{\"name\":\"\"}")),
            400,
            "/api/v1/test/validated")
        .andExpect(jsonPath("$.fieldErrors.name").isNotEmpty());
  }

  @Test
  void apiExceptionKeepsItsStatus() throws Exception {
    assertProblem(
            mockMvc.perform(
                get("/api/v1/test/conflict").header("Authorization", bearer("CUSTOMER"))),
            409,
            "/api/v1/test/conflict")
        .andExpect(jsonPath("$.detail").value("Slot already taken"));
  }

  @Test
  void unexpectedExceptionIsGeneric500AndLogged(CapturedOutput output) throws Exception {
    var result =
        assertProblem(
                mockMvc.perform(
                    get("/api/v1/test/boom").header("Authorization", bearer("CUSTOMER"))),
                500,
                "/api/v1/test/boom")
            .andExpect(jsonPath("$.detail").value("Unexpected server error"))
            .andReturn();

    var body = result.getResponse().getContentAsString();
    assertThat(body)
        .doesNotContain("secret internal detail")
        .doesNotContain("IllegalStateException")
        .doesNotContain("com.snapserve")
        .doesNotContain("stackTrace");
    assertThat(output.getAll())
        .contains("Unhandled exception")
        .contains("java.lang.IllegalStateException: secret internal detail")
        .contains("at com.snapserve.support.ProblemTestController.boom");
  }

  @Test
  void disallowedOriginIsProblem403() throws Exception {
    assertProblem(
            mockMvc.perform(
                post("/api/v1/auth/login")
                    .header("Origin", "http://evil.example")
                    .header("X-Request-Id", "cors-1")
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{}")),
            403,
            "/api/v1/auth/login")
        .andExpect(jsonPath("$.title").value("Forbidden"))
        .andExpect(
            jsonPath("$.detail").value("This origin is not allowed to call the SnapServe API"))
        .andExpect(jsonPath("$.requestId").value("cors-1"));
  }

  @Test
  void disallowedOriginPreflightIsProblem403() throws Exception {
    assertProblem(
        mockMvc.perform(
            options("/api/v1/auth/refresh")
                .header("Origin", "http://evil.example")
                .header("Access-Control-Request-Method", "POST")),
        403,
        "/api/v1/auth/refresh");
  }

  @Test
  void allowedOriginPreflightSucceedsWithCredentials() throws Exception {
    mockMvc
        .perform(
            options("/api/v1/auth/refresh")
                .header("Origin", "http://localhost:5173")
                .header("Access-Control-Request-Method", "POST"))
        .andExpect(status().isOk())
        .andExpect(header().string("Access-Control-Allow-Origin", "http://localhost:5173"))
        .andExpect(header().string("Access-Control-Allow-Credentials", "true"));
  }

  private ResultActions assertProblem(ResultActions actions, int status, String instance)
      throws Exception {
    return actions
        .andExpect(status().is(status))
        .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON))
        .andExpect(jsonPath("$.status").value(status))
        .andExpect(jsonPath("$.title").isNotEmpty())
        .andExpect(jsonPath("$.detail").isNotEmpty())
        .andExpect(jsonPath("$.instance").value(instance));
  }

  private String bearer(String role) {
    var key =
        new SecretKeySpec(jwtProperties.secret().getBytes(StandardCharsets.UTF_8), "HmacSHA512");
    var encoder = new NimbusJwtEncoder(new ImmutableSecret<>(key));
    var now = Instant.now();
    var claims =
        JwtClaimsSet.builder()
            .subject("00000000-0000-0000-0000-000000000001")
            .issuedAt(now)
            .expiresAt(now.plusSeconds(300))
            .claim("role", role)
            .build();
    var header = JwsHeader.with(MacAlgorithm.HS512).build();
    return "Bearer " + encoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
  }
}
