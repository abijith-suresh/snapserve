package com.snapserve;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.snapserve.support.PostgresTestConfig;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/**
 * Exports the OpenAPI spec the frontend client is generated from. Gradle passes the output path
 * (the committed snapshot under frontend/), so every test run refreshes it and CI can fail when the
 * committed copy is stale.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(PostgresTestConfig.class)
class OpenApiSpecExportTest {

  static final String OUTPUT_PROPERTY = "snapserve.openapi.output";

  @Autowired MockMvc mockMvc;

  @Test
  void exportsTheSpec() throws Exception {
    var spec =
        mockMvc
            .perform(get("/v3/api-docs"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString(StandardCharsets.UTF_8);

    assertThat(JsonPath.<Map<String, Object>>read(spec, "$.paths"))
        .containsKeys(
            "/api/v1/auth/register",
            "/api/v1/auth/login",
            "/api/v1/auth/refresh",
            "/api/v1/auth/logout",
            "/api/v1/auth/forgot-password",
            "/api/v1/auth/reset-password",
            "/api/v1/me",
            "/api/v1/categories",
            "/api/v1/cities",
            "/api/v1/providers/me/profile",
            "/api/v1/providers/me/offerings",
            "/api/v1/providers/me/offerings/{offeringId}",
            "/api/v1/notifications",
            "/api/v1/notifications/unread-count",
            "/api/v1/notifications/{notificationId}/read",
            "/api/v1/notifications/read-all")
        .doesNotContainKey("/api/v1/test/ok");
    assertThat(JsonPath.<String>read(spec, "$.components.securitySchemes.bearerAuth.scheme"))
        .isEqualTo("bearer");
    assertThat(JsonPath.<List<String>>read(spec, "$.components.schemas.RegisterRequest.required"))
        .containsExactlyInAnyOrder("displayName", "email", "password", "role");
    assertThat(
            JsonPath.<List<String>>read(
                spec, "$.components.schemas.RegisterRequest.properties.role.enum"))
        .containsExactly("CUSTOMER", "PROVIDER");

    // Pro-only operations document their 401 and 403 through the shared meta-annotation.
    assertThat(
            JsonPath.<Map<String, Object>>read(
                spec, "$.paths['/api/v1/providers/me/offerings'].post.responses"))
        .containsKeys("201", "400", "401", "403", "409");

    var output = System.getProperty(OUTPUT_PROPERTY);
    if (output != null && !output.isBlank()) {
      var path = Path.of(output);
      Files.createDirectories(path.getParent());
      Files.writeString(path, spec.strip() + "\n", StandardCharsets.UTF_8);
    }
  }
}
