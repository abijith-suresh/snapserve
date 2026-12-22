package com.snapserve.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.snapserve.support.PostgresTestConfig;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.time.Duration;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;

/** A mail server that hangs, then one that is gone: requests and health carry on. */
@SpringBootTest(properties = "spring.mail.properties.mail.smtp.timeout=1000")
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(PostgresTestConfig.class)
@ExtendWith(OutputCaptureExtension.class)
class MailOutageIntegrationTest {

  private static final String FAILURE = "Could not send the password-reset email";

  /** Accepts connections into its backlog and never says a word. */
  private static final ServerSocket SILENT = listen();

  @DynamicPropertySource
  static void mail(DynamicPropertyRegistry registry) {
    registry.add("spring.mail.host", () -> "127.0.0.1");
    registry.add("spring.mail.port", SILENT::getLocalPort);
  }

  @Autowired MockMvc mockMvc;

  @Test
  void requestsAndHealthCarryOnAndTheLogKeepsSecrets(CapturedOutput output) throws Exception {
    var hanging = signUp();
    var started = System.nanoTime();

    forgot(hanging);

    assertThat(Duration.ofNanos(System.nanoTime() - started)).isLessThan(Duration.ofSeconds(1));
    await(output, 1);

    SILENT.close();
    var refused = signUp();
    forgot(refused);
    await(output, 2);

    mockMvc
        .perform(get("/actuator/health"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.status").value("UP"));
    mockMvc.perform(get("/actuator/health/readiness")).andExpect(status().isOk());
    assertThat(output.getAll())
        .contains("u***@example.com")
        .doesNotContain(hanging)
        .doesNotContain(refused)
        .doesNotContain("#token=");
  }

  private static void await(CapturedOutput output, int failures) throws InterruptedException {
    var deadline = System.nanoTime() + Duration.ofSeconds(20).toNanos();
    while (output.getAll().split(FAILURE, -1).length - 1 < failures) {
      assertThat(System.nanoTime()).as("waiting for failure %s", failures).isLessThan(deadline);
      Thread.sleep(50);
    }
  }

  private void forgot(String email) throws Exception {
    mockMvc
        .perform(
            post("/api/v1/auth/forgot-password")
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"email\": \"%s\"}".formatted(email)))
        .andExpect(status().isAccepted());
  }

  private String signUp() throws Exception {
    var email = "user-" + UUID.randomUUID() + "@example.com";
    mockMvc
        .perform(
            post("/api/v1/auth/register")
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"displayName": "Asha Rao", "email": "%s", "password": "correct horse battery",
                     "role": "CUSTOMER"}
                    """
                        .formatted(email)))
        .andExpect(status().isCreated());
    return email;
  }

  private static ServerSocket listen() {
    try {
      return new ServerSocket(0, 50, InetAddress.getByName("127.0.0.1"));
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }
}
