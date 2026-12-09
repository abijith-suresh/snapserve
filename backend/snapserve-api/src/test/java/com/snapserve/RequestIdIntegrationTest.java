package com.snapserve;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;

import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.OutputStreamAppender;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import com.snapserve.shared.security.JwtProperties;
import com.snapserve.support.PostgresTestConfig;
import com.snapserve.support.ProblemTestController;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import javax.crypto.spec.SecretKeySpec;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.logging.logback.StructuredLogEncoder;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.core.env.Environment;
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
class RequestIdIntegrationTest {

  private static final String HEADER = "X-Request-Id";

  @Autowired MockMvc mockMvc;
  @Autowired JwtProperties jwtProperties;
  @Autowired Environment environment;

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
  void prodProfileEnablesStructuredConsoleLogging() {
    assertThat(environment.getProperty("logging.structured.format.console")).isEqualTo("ecs");
  }

  @Test
  void ecsLogLineContainsRequestId() throws Exception {
    // Attach our own ECS appender so the check does not depend on how the shared test JVM
    // initialised logging; the prod profile wiring is asserted separately above.
    var logger = (Logger) LoggerFactory.getLogger(ProblemTestController.class);
    var out = new ByteArrayOutputStream();
    var encoder = new StructuredLogEncoder();
    encoder.setContext(logger.getLoggerContext());
    encoder.setFormat("ecs");
    encoder.start();
    var appender = new OutputStreamAppender<ILoggingEvent>();
    appender.setContext(logger.getLoggerContext());
    appender.setEncoder(encoder);
    appender.setOutputStream(out);
    appender.start();
    logger.addAppender(appender);
    try {
      mockMvc.perform(
          get("/api/v1/test/ok").header(HEADER, "log-line-1").header("Authorization", bearer()));
    } finally {
      logger.detachAppender(appender);
      appender.stop();
    }
    var line = out.toString(StandardCharsets.UTF_8).strip();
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
