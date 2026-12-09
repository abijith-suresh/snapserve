package com.snapserve.support;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

/** Signs accounts up (or the test admin in) over HTTP and hands back what tests need. */
public final class TestAccounts {

  public static final String PASSWORD = "correct horse battery";

  /** The admin bootstrapped from application-test.yml. */
  private static final String ADMIN_EMAIL = "admin@snapserve.test";

  private static final String ADMIN_PASSWORD = "admin-password-for-tests";

  private TestAccounts() {}

  /** A signed-in account: its id and an access token for the Authorization header. */
  public record SignedIn(UUID id, String accessToken) {
    public String bearer() {
      return "Bearer " + accessToken;
    }
  }

  public static SignedIn pro(MockMvc mockMvc, String displayName) throws Exception {
    return register(mockMvc, displayName, "PROVIDER");
  }

  public static SignedIn customer(MockMvc mockMvc) throws Exception {
    return register(mockMvc, "Asha Rao", "CUSTOMER");
  }

  public static SignedIn admin(MockMvc mockMvc) throws Exception {
    var body =
        """
        {"email": "%s", "password": "%s"}
        """
            .formatted(ADMIN_EMAIL, ADMIN_PASSWORD);
    return signedIn(
        mockMvc
            .perform(
                post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isOk())
            .andReturn()
            .getResponse()
            .getContentAsString(StandardCharsets.UTF_8));
  }

  private static SignedIn register(MockMvc mockMvc, String displayName, String role)
      throws Exception {
    var body =
        """
        {"displayName": "%s", "email": "%s", "password": "%s", "role": "%s"}
        """
            .formatted(displayName, "user-" + UUID.randomUUID() + "@example.com", PASSWORD, role);
    return signedIn(
        mockMvc
            .perform(
                post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON).content(body))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString(StandardCharsets.UTF_8));
  }

  private static SignedIn signedIn(String json) {
    return new SignedIn(
        UUID.fromString(JsonPath.read(json, "$.account.id")), JsonPath.read(json, "$.accessToken"));
  }
}
