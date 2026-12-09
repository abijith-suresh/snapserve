package com.snapserve;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;

import com.nimbusds.jose.jwk.source.ImmutableSecret;
import com.snapserve.shared.security.JwtProperties;
import com.snapserve.support.PostgresTestConfig;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles({"test", "prod"})
@Import(PostgresTestConfig.class)
@ExtendWith(OutputCaptureExtension.class)
class RequestIdIntegrationTest {

  private static final String HEADER = "X-Request-Id";

  @Autowired MockMvc mockMvc;
  @Autowired JwtProperties jwtProperties;

  @Test
  void inboundIdIsEchoed() throws Exception {
    var response =
        mockMvc
            .perform(get("/api/v1/test/ok").header(HEADER, "abc-123._X"))
            .andReturn()
            .getResponse();
    assertThat(response.getHeader(HEADER)).isEqualTo("abc-123._X");
  }

  @Test
  void idIsGeneratedWhenAbsent() throws Exception {
    var response = mockMvc.perform(get("/api/v1/test/ok")).andReturn().getResponse();
    assertThat(response.getHeader(HEADER))
        .matches("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");
  }

  @Test
  void invalidInboundIdIsReplaced() throws Exception {
    for (var bad : new String[] {"has space", "semi;colon", "x".repeat(129), "café"}) {
      var response =
          mockMvc.perform(get("/api/v1/test/ok").header(HEADER, bad)).andReturn().getResponse();
      assertThat(response.getHeader(HEADER)).isNotEqualTo(bad).hasSizeBetween(1, 128);
    }
  }

  @Test
  void problem404CarriesRequestId() throws Exception {
    var result =
        mockMvc
            .perform(get("/api/v1/nothing-here").header(HEADER, "req-404"))
            .andExpect(jsonPath("$.requestId").value("req-404"))
            .andReturn();
    assertThat(result.getResponse().getHeader(HEADER)).isEqualTo("req-404");
  }

  @Test
  void problem401CarriesGeneratedRequestId() throws Exception {
    var result = mockMvc.perform(get("/api/v1/test/ok")).andReturn();
    var header = result.getResponse().getHeader(HEADER);
    assertThat(result.getResponse().getStatus()).isEqualTo(401);
    assertThat(header).isNotBlank();
    assertThat(result.getResponse().getContentAsString())
        .contains("\"requestId\":\"" + header + "\"");
  }

  @Test
  void mdcIsClearedAfterRequest() throws Exception {
    mockMvc.perform(get("/api/v1/test/ok").header(HEADER, "cleanup-1"));
    assertThat(MDC.get("requestId")).isNull();
  }

  @Test
  void jsonLogLineContainsRequestId(CapturedOutput output) throws Exception {
    mockMvc.perform(
        get("/api/v1/test/ok").header(HEADER, "log-line-1").header("Authorization", bearer()));
    var line =
        output
            .getAll()
            .lines()
            .filter(l -> l.contains("ok endpoint reached"))
            .findFirst()
            .orElseThrow();
    assertThat(line)
        .startsWith("{")
        .contains("\"requestId\":\"log-line-1\"")
        .contains("\"message\":\"ok endpoint reached\"")
        .contains("\"@timestamp\"")
        .contains("\"level\":\"INFO\"")
        .contains("\"logger\":\"com.snapserve.support.ProblemTestController\"");
  }

  private String bearer() {
    var key =
        new SecretKeySpec(jwtProperties.secret().getBytes(StandardCharsets.UTF_8), "HmacSHA512");
    var encoder = new NimbusJwtEncoder(new ImmutableSecret<>(key));
    var now = Instant.now();
    var claims =
        JwtClaimsSet.builder()
            .subject("00000000-0000-0000-0000-000000000001")
            .issuedAt(now)
            .expiresAt(now.plusSeconds(300))
            .claim("role", "CUSTOMER")
            .build();
    var header = JwsHeader.with(MacAlgorithm.HS512).build();
    return "Bearer " + encoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
  }
}
