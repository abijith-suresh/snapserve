package com.snapserve.admin;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.snapserve.support.PostgresTestConfig;
import com.snapserve.support.TestAccounts;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/** Every admin operation in the API description is closed to everyone but an admin. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(PostgresTestConfig.class)
class AdminAccessIntegrationTest {

  private static final MediaType PROBLEM_JSON = MediaType.valueOf("application/problem+json");

  @Autowired MockMvc mockMvc;

  @Test
  void anonymousCallersGet401AndOtherRoles403OnEveryAdminOperation() throws Exception {
    var customer = TestAccounts.customer(mockMvc);
    var pro = TestAccounts.pro(mockMvc, "Ravi Kumar");
    var operations = adminOperations();
    // Guards against the loop below silently checking nothing.
    assertThat(operations).hasSize(18);

    for (var operation : operations) {
      var path = operation.path().replaceAll("\\{[^}]+}", UUID.randomUUID().toString());
      var anonymous =
          request(operation.method(), path).contentType(MediaType.APPLICATION_JSON).content("{}");
      mockMvc
          .perform(anonymous)
          .andExpect(status().isUnauthorized())
          .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON));
      for (var account : List.of(customer, pro)) {
        mockMvc
            .perform(
                request(operation.method(), path)
                    .header(HttpHeaders.AUTHORIZATION, account.bearer())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content("{}"))
            .andExpect(status().isForbidden())
            .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON));
      }
    }
  }

  private record Endpoint(HttpMethod method, String path) {}

  private List<Endpoint> adminOperations() throws Exception {
    var spec =
        mockMvc
            .perform(get("/v3/api-docs"))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString(StandardCharsets.UTF_8);
    Map<String, Map<String, Object>> paths = JsonPath.read(spec, "$.paths");
    var operations = new ArrayList<Endpoint>();
    paths.forEach((path, methods) -> {
      if (path.startsWith("/api/v1/admin/")) {
        methods
            .keySet()
            .forEach(method ->
                operations.add(
                    new Endpoint(HttpMethod.valueOf(method.toUpperCase(Locale.ROOT)), path)));
      }
    });
    return operations;
  }
}
