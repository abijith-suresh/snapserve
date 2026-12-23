package com.snapserve.provider;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.snapserve.support.PostgresTestConfig;
import com.snapserve.support.TestAccounts;
import com.snapserve.support.TestAccounts.SignedIn;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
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

/** The signed-in pro's profile and onboarding status over HTTP, against a real Postgres. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(PostgresTestConfig.class)
class ProviderProfileIntegrationTest {

  static final String PROFILE = "/api/v1/providers/me/profile";
  static final String PROBLEM_JSON = "application/problem+json";
  static final String BENGALURU = "20000000-0000-4000-8000-000000000001";
  static final String KOCHI = "20000000-0000-4000-8000-000000000005";
  static final String PLUMBING = "10000000-0000-4000-8000-000000000001";

  @Autowired MockMvc mockMvc;
  @Autowired JdbcTemplate jdbc;
  @Autowired ProviderProfileService profiles;

  @Test
  void aNewProStartsWithAnEmptyProfile() throws Exception {
    var pro = TestAccounts.pro(mockMvc, "Ravi Kumar");

    getProfile(pro)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.id").value(pro.id().toString()))
        .andExpect(jsonPath("$.displayName").value("Ravi Kumar"))
        .andExpect(jsonPath("$.headline").value(nullValue()))
        .andExpect(jsonPath("$.phone").value(nullValue()))
        .andExpect(jsonPath("$.cities").isEmpty())
        .andExpect(jsonPath("$.onboarding.profileComplete").value(false))
        .andExpect(jsonPath("$.onboarding.hasActiveOffering").value(false))
        .andExpect(jsonPath("$.onboarding.complete").value(false))
        .andExpect(jsonPath("$.publiclyVisible").value(false));
  }

  @Test
  void updatingReplacesTheProfileNameAndPhone() throws Exception {
    var pro = TestAccounts.pro(mockMvc, "Ravi");

    putProfile(pro, validBody("  Ravi Kumar ", "[\"%s\", \"%s\"]".formatted(KOCHI, BENGALURU)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.displayName").value("Ravi Kumar"))
        .andExpect(jsonPath("$.headline").value("Licensed plumber"))
        .andExpect(jsonPath("$.bio").value("Ten years of fixing leaks."))
        .andExpect(jsonPath("$.phone").value("+91 98765 43210"))
        .andExpect(jsonPath("$.yearsExperience").value(10))
        .andExpect(jsonPath("$.cities[0].slug").value("bengaluru"))
        .andExpect(jsonPath("$.cities[1].slug").value("kochi"))
        .andExpect(jsonPath("$.onboarding.profileComplete").value(true))
        .andExpect(jsonPath("$.onboarding.complete").value(false));

    mockMvc
        .perform(get("/api/v1/me").header(HttpHeaders.AUTHORIZATION, pro.bearer()))
        .andExpect(jsonPath("$.displayName").value("Ravi Kumar"));
    assertThat(
            jdbc.queryForObject("SELECT phone FROM accounts WHERE id = ?", String.class, pro.id()))
        .isEqualTo("+91 98765 43210");

    // Replacing the cities drops the ones left out.
    putProfile(pro, validBody("Ravi Kumar", "[\"%s\"]".formatted(KOCHI)))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.cities.length()").value(1))
        .andExpect(jsonPath("$.cities[0].slug").value("kochi"));
  }

  @Test
  void requiredFieldsAreReportedPerField() throws Exception {
    var pro = TestAccounts.pro(mockMvc, "Ravi");

    assertProblem(
            putProfile(
                pro,
                """
                {"displayName": " ", "headline": "", "bio": "", "phone": "call me",
                 "yearsExperience": 81, "cityIds": []}
                """),
            400)
        .andExpect(jsonPath("$.fieldErrors.displayName").value("Enter your name"))
        .andExpect(jsonPath("$.fieldErrors.headline").value("Add a headline"))
        .andExpect(jsonPath("$.fieldErrors.bio").value("Tell customers about your work"))
        .andExpect(
            jsonPath("$.fieldErrors.phone")
                .value("Enter a valid phone number, like +91 98765 43210"))
        .andExpect(jsonPath("$.fieldErrors.yearsExperience").value("Enter a number from 0 to 80"))
        .andExpect(jsonPath("$.fieldErrors.cityIds").value("Choose at least one city"));

    assertProblem(putProfile(pro, "{}"), 400)
        .andExpect(jsonPath("$.fieldErrors.phone").value("Enter a phone number"))
        .andExpect(jsonPath("$.fieldErrors.cityIds").value("Choose at least one city"));
  }

  @Test
  void citiesMustBeListed() throws Exception {
    var pro = TestAccounts.pro(mockMvc, "Ravi");
    var inactive = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO cities (id, slug, name, active) VALUES (?, ?, ?, false)",
        inactive,
        "closed-" + inactive.toString().substring(0, 8),
        "Closed " + inactive);

    for (var city : new UUID[] {UUID.randomUUID(), inactive}) {
      assertProblem(putProfile(pro, validBody("Ravi", "[\"%s\"]".formatted(city))), 400)
          .andExpect(jsonPath("$.fieldErrors.cityIds").value("Choose from the listed cities"));
    }
    getProfile(pro).andExpect(jsonPath("$.cities").isEmpty());
  }

  @Test
  void onboardingCompletesWithAnActiveOfferingAndStaysComplete() throws Exception {
    var pro = TestAccounts.pro(mockMvc, "Ravi");
    putProfile(pro, validBody("Ravi", "[\"%s\"]".formatted(BENGALURU))).andExpect(status().isOk());

    var created =
        mockMvc
            .perform(
                post("/api/v1/providers/me/offerings")
                    .header(HttpHeaders.AUTHORIZATION, pro.bearer())
                    .contentType(MediaType.APPLICATION_JSON)
                    .content(
                        """
                        {"categoryId": "%s", "title": "Fix a leaking tap", "pricingType": "FIXED",
                         "price": 499, "durationMinutes": 60}
                        """
                            .formatted(PLUMBING)))
            .andExpect(status().isCreated())
            .andReturn()
            .getResponse()
            .getContentAsString(StandardCharsets.UTF_8);

    getProfile(pro)
        .andExpect(jsonPath("$.onboarding.profileComplete").value(true))
        .andExpect(jsonPath("$.onboarding.hasActiveOffering").value(true))
        .andExpect(jsonPath("$.onboarding.complete").value(true))
        .andExpect(jsonPath("$.approval").value("UNDER_REVIEW"))
        .andExpect(jsonPath("$.publiclyVisible").value(false));
    approve(pro);
    getProfile(pro)
        .andExpect(jsonPath("$.approval").value("APPROVED"))
        .andExpect(jsonPath("$.publiclyVisible").value(true));

    mockMvc
        .perform(
            patch("/api/v1/providers/me/offerings/" + JsonPath.read(created, "$.id"))
                .header(HttpHeaders.AUTHORIZATION, pro.bearer())
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"active\": false}"))
        .andExpect(status().isOk());

    getProfile(pro)
        .andExpect(jsonPath("$.onboarding.hasActiveOffering").value(false))
        .andExpect(jsonPath("$.onboarding.complete").value(true))
        .andExpect(jsonPath("$.publiclyVisible").value(false));
  }

  @Test
  void anOfferingAloneDoesNotCompleteOnboarding() throws Exception {
    var pro = TestAccounts.pro(mockMvc, "Ravi");
    mockMvc
        .perform(
            post("/api/v1/providers/me/offerings")
                .header(HttpHeaders.AUTHORIZATION, pro.bearer())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    """
                    {"categoryId": "%s", "title": "Fix a tap", "pricingType": "HOURLY",
                     "price": 300, "minimumDurationMinutes": 60}
                    """
                        .formatted(PLUMBING)))
        .andExpect(status().isCreated());

    // An empty profile with a service is not something customers should see.
    getProfile(pro)
        .andExpect(jsonPath("$.onboarding.hasActiveOffering").value(true))
        .andExpect(jsonPath("$.onboarding.complete").value(false))
        .andExpect(jsonPath("$.publiclyVisible").value(false));
    assertThat(profiles.isPubliclyVisible(pro.id())).isFalse();

    // Finishing the profile afterwards completes it.
    putProfile(pro, validBody("Ravi", "[\"%s\"]".formatted(BENGALURU)))
        .andExpect(jsonPath("$.onboarding.complete").value(true))
        .andExpect(jsonPath("$.publiclyVisible").value(false));
    approve(pro);
    assertThat(profiles.isPubliclyVisible(pro.id())).isTrue();

    // A suspended pro is hidden even though everything else is in place.
    jdbc.update("UPDATE accounts SET suspended_at = now() WHERE id = ?", pro.id());
    assertThat(profiles.isPubliclyVisible(pro.id())).isFalse();
  }

  private void approve(SignedIn pro) {
    jdbc.update("UPDATE provider_profiles SET approved_at = now() WHERE account_id = ?", pro.id());
  }

  @Test
  void anonymousCallersGet401() throws Exception {
    assertProblem(mockMvc.perform(get(PROFILE)), 401);
    assertProblem(
        mockMvc.perform(
            put(PROFILE)
                .contentType(MediaType.APPLICATION_JSON)
                .content(validBody("Ravi", "[\"%s\"]".formatted(BENGALURU)))),
        401);
  }

  @Test
  void customersAndAdminsGet403() throws Exception {
    for (var account :
        new SignedIn[] {TestAccounts.customer(mockMvc), TestAccounts.admin(mockMvc)}) {
      assertProblem(getProfile(account), 403);
      assertProblem(putProfile(account, validBody("Ravi", "[\"%s\"]".formatted(BENGALURU))), 403);
    }
  }

  @Test
  void aSuspendedProGets403() throws Exception {
    var pro = TestAccounts.pro(mockMvc, "Ravi");
    jdbc.update("UPDATE accounts SET suspended_at = now() WHERE id = ?", pro.id());

    assertProblem(getProfile(pro), 403)
        .andExpect(jsonPath("$.detail").value("This account is suspended"));
  }

  static String validBody(String displayName, String cityIds) {
    return """
    {"displayName": "%s", "headline": "Licensed plumber", "bio": "Ten years of fixing leaks.",
     "phone": "+91 98765 43210", "yearsExperience": 10, "cityIds": %s}
    """
        .formatted(displayName, cityIds);
  }

  private ResultActions getProfile(SignedIn account) throws Exception {
    return mockMvc.perform(get(PROFILE).header(HttpHeaders.AUTHORIZATION, account.bearer()));
  }

  private ResultActions putProfile(SignedIn account, String body) throws Exception {
    return mockMvc.perform(
        put(PROFILE)
            .header(HttpHeaders.AUTHORIZATION, account.bearer())
            .contentType(MediaType.APPLICATION_JSON)
            .content(body));
  }

  static ResultActions assertProblem(ResultActions actions, int status) throws Exception {
    return actions
        .andExpect(status().is(status))
        .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON))
        .andExpect(jsonPath("$.status").value(status))
        .andExpect(jsonPath("$.detail").isNotEmpty());
  }
}
