package com.snapserve.provider;

import static com.snapserve.provider.ProviderProfileIntegrationTest.PLUMBING;
import static com.snapserve.provider.ProviderProfileIntegrationTest.assertProblem;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.matchesPattern;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.snapserve.support.PostgresTestConfig;
import com.snapserve.support.TestAccounts;
import com.snapserve.support.TestAccounts.SignedIn;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import org.junit.jupiter.api.Nested;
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

/**
 * The signed-in pro's offerings over HTTP, against a real Postgres: success, every validation rule,
 * title uniqueness, pausing, and who may call what. Each test signs up its own pros.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(PostgresTestConfig.class)
class OfferingIntegrationTest {

  static final String OFFERINGS = "/api/v1/providers/me/offerings";
  static final String ELECTRICAL = "10000000-0000-4000-8000-000000000002";
  static final String STEPS = "Use 30-minute steps, from 30 minutes to 12 hours";

  @Autowired MockMvc mockMvc;
  @Autowired JdbcTemplate jdbc;

  @Nested
  class Create {

    @Test
    void aFixedPriceService() throws Exception {
      var pro = TestAccounts.pro(mockMvc, "Ravi");

      create(
              pro,
              """
              {"categoryId": "%s", "title": "  Fix a leaking tap ", "description": "Parts extra.",
               "pricingType": "FIXED", "price": 499, "durationMinutes": 60}
              """
                  .formatted(PLUMBING))
          .andExpect(status().isCreated())
          .andExpect(
              header()
                  .string(
                      HttpHeaders.LOCATION, matchesPattern(".*" + OFFERINGS + "/[0-9a-f-]{36}")))
          .andExpect(jsonPath("$.id").isNotEmpty())
          .andExpect(jsonPath("$.category.id").value(PLUMBING))
          .andExpect(jsonPath("$.category.slug").value("plumbing"))
          .andExpect(jsonPath("$.category.name").value("Plumbing"))
          .andExpect(jsonPath("$.title").value("Fix a leaking tap"))
          .andExpect(jsonPath("$.description").value("Parts extra."))
          .andExpect(jsonPath("$.pricingType").value("FIXED"))
          .andExpect(jsonPath("$.price").value(499))
          // Money always carries two decimals.
          .andExpect(content().string(containsString("\"price\":499.00")))
          .andExpect(jsonPath("$.currency").value("INR"))
          .andExpect(jsonPath("$.durationMinutes").value(60))
          .andExpect(jsonPath("$.minimumDurationMinutes").value(nullValue()))
          .andExpect(jsonPath("$.active").value(true))
          .andExpect(jsonPath("$.createdAt").isNotEmpty());
    }

    @Test
    void anHourlyService() throws Exception {
      var pro = TestAccounts.pro(mockMvc, "Ravi");

      create(pro, hourly("Deep clean", "350.50", 120))
          .andExpect(status().isCreated())
          .andExpect(jsonPath("$.pricingType").value("HOURLY"))
          .andExpect(jsonPath("$.price").value(350.5))
          .andExpect(content().string(containsString("\"price\":350.50")))
          .andExpect(jsonPath("$.minimumDurationMinutes").value(120))
          .andExpect(jsonPath("$.durationMinutes").value(nullValue()));
    }

    @Test
    void missingFieldsAreReportedPerField() throws Exception {
      var pro = TestAccounts.pro(mockMvc, "Ravi");

      assertProblem(create(pro, "{}"), 400)
          .andExpect(jsonPath("$.fieldErrors.categoryId").value("Choose a category"))
          .andExpect(jsonPath("$.fieldErrors.title").value("Give the service a title"))
          .andExpect(jsonPath("$.fieldErrors.price").value("Enter a price"))
          .andExpect(
              jsonPath("$.fieldErrors.pricingType")
                  .value("Choose a fixed price or an hourly rate"));
    }

    @Test
    void fixedNeedsADurationInThirtyMinuteSteps() throws Exception {
      var pro = TestAccounts.pro(mockMvc, "Ravi");

      assertProblem(create(pro, fixed("Tap", "499", null)), 400)
          .andExpect(jsonPath("$.fieldErrors.durationMinutes").value("Choose how long it takes"));
      for (var minutes : new int[] {0, 15, 45, 750, 1440}) {
        assertProblem(create(pro, fixed("Tap", "499", minutes)), 400)
            .andExpect(jsonPath("$.fieldErrors.durationMinutes").value(STEPS));
      }
      assertProblem(
              create(
                  pro,
                  """
                  {"categoryId": "%s", "title": "Tap", "pricingType": "FIXED", "price": 499,
                   "durationMinutes": 60, "minimumDurationMinutes": 60}
                  """
                      .formatted(PLUMBING)),
              400)
          .andExpect(
              jsonPath("$.fieldErrors.minimumDurationMinutes")
                  .value("Only hourly services have a minimum length"));
      create(pro, fixed("Tap", "499", 720)).andExpect(status().isCreated());
    }

    @Test
    void hourlyNeedsAMinimumInThirtyMinuteSteps() throws Exception {
      var pro = TestAccounts.pro(mockMvc, "Ravi");

      assertProblem(create(pro, hourly("Clean", "300", null)), 400)
          .andExpect(
              jsonPath("$.fieldErrors.minimumDurationMinutes")
                  .value("Choose the shortest booking you take"));
      assertProblem(create(pro, hourly("Clean", "300", 100)), 400)
          .andExpect(jsonPath("$.fieldErrors.minimumDurationMinutes").value(STEPS));
      assertProblem(
              create(
                  pro,
                  """
                  {"categoryId": "%s", "title": "Clean", "pricingType": "HOURLY", "price": 300,
                   "minimumDurationMinutes": 60, "durationMinutes": 60}
                  """
                      .formatted(PLUMBING)),
              400)
          .andExpect(
              jsonPath("$.fieldErrors.durationMinutes")
                  .value("Only fixed-price services have a set length"));
    }

    @Test
    void priceMustBePositiveAndInRupeesAndPaise() throws Exception {
      var pro = TestAccounts.pro(mockMvc, "Ravi");

      for (var price : new String[] {"0", "-10"}) {
        assertProblem(create(pro, fixed("Tap", price, 60)), 400)
            .andExpect(jsonPath("$.fieldErrors.price").value("Enter an amount above ₹0"));
      }
      assertProblem(create(pro, fixed("Tap", "499.999", 60)), 400)
          .andExpect(jsonPath("$.fieldErrors.price").value("Use at most two decimal places"));
      assertProblem(create(pro, fixed("Tap", "1000000.01", 60)), 400)
          .andExpect(jsonPath("$.fieldErrors.price").value("Use at most ₹10,00,000"));
      assertProblem(create(pro, fixed("Tap", "\"lots\"", 60)), 400)
          .andExpect(jsonPath("$.fieldErrors.price").value("Has an invalid value"));
    }

    @Test
    void titleIsLimited() throws Exception {
      var pro = TestAccounts.pro(mockMvc, "Ravi");

      assertProblem(create(pro, fixed("x".repeat(121), "499", 60)), 400)
          .andExpect(jsonPath("$.fieldErrors.title").value("Use at most 120 characters"));
      assertProblem(create(pro, fixed("   ", "499", 60)), 400)
          .andExpect(jsonPath("$.fieldErrors.title").value("Give the service a title"));
    }

    @Test
    void theCategoryMustBeListed() throws Exception {
      var pro = TestAccounts.pro(mockMvc, "Ravi");
      var retired = inactiveCategory();

      for (var category : new UUID[] {UUID.randomUUID(), retired}) {
        assertProblem(create(pro, fixed("Tap", "499", 60, category.toString())), 400)
            .andExpect(
                jsonPath("$.fieldErrors.categoryId").value("Choose one of the listed categories"));
      }
      assertProblem(create(pro, fixed("Tap", "499", 60, "not-a-uuid")), 400)
          .andExpect(jsonPath("$.fieldErrors.categoryId").value("Has an invalid value"));
    }

    @Test
    void titlesAreUniquePerProIgnoringCase() throws Exception {
      var pro = TestAccounts.pro(mockMvc, "Ravi");
      var other = TestAccounts.pro(mockMvc, "Meena");
      create(pro, fixed("Fix a leaking tap", "499", 60)).andExpect(status().isCreated());

      assertProblem(create(pro, fixed("FIX A LEAKING TAP", "599", 30)), 409)
          .andExpect(
              jsonPath("$.fieldErrors.title").value("You already have a service with this title"));
      create(other, fixed("Fix a leaking tap", "499", 60)).andExpect(status().isCreated());
    }
  }

  @Nested
  class ListOwn {

    @Test
    void listsOnlyTheProsOwnServicesActiveFirst() throws Exception {
      var pro = TestAccounts.pro(mockMvc, "Ravi");
      var other = TestAccounts.pro(mockMvc, "Meena");
      var first = id(create(pro, fixed("First", "499", 60)));
      create(pro, hourly("Second", "300", 60));
      create(other, fixed("Not mine", "100", 30));
      update(pro, first, "{\"active\": false}").andExpect(status().isOk());

      list(pro)
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.length()").value(2))
          .andExpect(jsonPath("$[0].title").value("Second"))
          .andExpect(jsonPath("$[1].title").value("First"))
          .andExpect(jsonPath("$[1].active").value(false));
    }

    @Test
    void aNewProHasNone() throws Exception {
      list(TestAccounts.pro(mockMvc, "Ravi"))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$").isEmpty());
    }
  }

  @Nested
  class Update {

    @Test
    void changesOnlyTheGivenFields() throws Exception {
      var pro = TestAccounts.pro(mockMvc, "Ravi");
      var offering = id(create(pro, fixed("Fix a tap", "499", 60)));

      update(
              pro,
              offering,
              """
              {"price": 549, "categoryId": "%s", "description": "Includes a check-up."}
              """
                  .formatted(ELECTRICAL))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.title").value("Fix a tap"))
          .andExpect(jsonPath("$.price").value(549))
          .andExpect(jsonPath("$.durationMinutes").value(60))
          .andExpect(jsonPath("$.category.slug").value("electrical"))
          .andExpect(jsonPath("$.description").value("Includes a check-up."));

      update(pro, offering, "{\"description\": \"\"}")
          .andExpect(jsonPath("$.description").value(nullValue()));
    }

    @Test
    void switchingPricingTypeNeedsTheNewDuration() throws Exception {
      var pro = TestAccounts.pro(mockMvc, "Ravi");
      var offering = id(create(pro, fixed("Fix a tap", "499", 60)));

      assertProblem(update(pro, offering, "{\"pricingType\": \"HOURLY\"}"), 400)
          .andExpect(
              jsonPath("$.fieldErrors.minimumDurationMinutes")
                  .value("Choose the shortest booking you take"));
      update(pro, offering, "{\"pricingType\": \"HOURLY\", \"minimumDurationMinutes\": 90}")
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.pricingType").value("HOURLY"))
          .andExpect(jsonPath("$.minimumDurationMinutes").value(90))
          .andExpect(jsonPath("$.durationMinutes").value(nullValue()));
      assertProblem(update(pro, offering, "{\"minimumDurationMinutes\": 45}"), 400)
          .andExpect(jsonPath("$.fieldErrors.minimumDurationMinutes").value(STEPS));
    }

    @Test
    void pausesAndResumes() throws Exception {
      var pro = TestAccounts.pro(mockMvc, "Ravi");
      var offering = id(create(pro, fixed("Fix a tap", "499", 60)));

      update(pro, offering, "{\"active\": false}")
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.active").value(false));
      update(pro, offering, "{\"active\": true}")
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.active").value(true));
    }

    @Test
    void resumingNeedsAListedCategory() throws Exception {
      var pro = TestAccounts.pro(mockMvc, "Ravi");
      var retired = inactiveCategory();
      var offering = id(create(pro, fixed("Fix a tap", "499", 60)));
      update(pro, offering, "{\"active\": false}").andExpect(status().isOk());
      jdbc.update(
          "UPDATE service_offerings SET category_id = ? WHERE id = ?",
          retired,
          UUID.fromString(offering));

      // Editing a paused service in a retired category is fine; resuming it is not.
      update(pro, offering, "{\"price\": 599}").andExpect(status().isOk());
      assertProblem(update(pro, offering, "{\"active\": true}"), 400)
          .andExpect(
              jsonPath("$.fieldErrors.categoryId").value("Choose one of the listed categories"));
      update(pro, offering, "{\"active\": true, \"categoryId\": \"%s\"}".formatted(PLUMBING))
          .andExpect(status().isOk());
    }

    @Test
    void titleStaysUniqueButMayKeepItsOwn() throws Exception {
      var pro = TestAccounts.pro(mockMvc, "Ravi");
      create(pro, fixed("Fix a tap", "499", 60));
      var second = id(create(pro, fixed("Unblock a drain", "699", 60)));

      assertProblem(update(pro, second, "{\"title\": \"fix a TAP\"}"), 409)
          .andExpect(
              jsonPath("$.fieldErrors.title").value("You already have a service with this title"));
      update(pro, second, "{\"title\": \"UNBLOCK A DRAIN\"}")
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.title").value("UNBLOCK A DRAIN"));
    }

    @Test
    void anotherProsServiceIs403AndAnUnknownOneIs404() throws Exception {
      var owner = TestAccounts.pro(mockMvc, "Ravi");
      var intruder = TestAccounts.pro(mockMvc, "Mallory");
      var offering = id(create(owner, fixed("Fix a tap", "499", 60)));

      assertProblem(update(intruder, offering, "{\"active\": false}"), 403)
          .andExpect(jsonPath("$.detail").value("This service belongs to another pro"));
      assertProblem(update(intruder, UUID.randomUUID().toString(), "{\"active\": false}"), 404);
      list(owner).andExpect(jsonPath("$[0].active").value(true));
    }
  }

  @Nested
  class Access {

    @Test
    void anonymousCallersGet401() throws Exception {
      assertProblem(mockMvc.perform(get(OFFERINGS)), 401);
      assertProblem(
          mockMvc.perform(
              post(OFFERINGS)
                  .contentType(MediaType.APPLICATION_JSON)
                  .content(fixed("Tap", "499", 60))),
          401);
      assertProblem(
          mockMvc.perform(
              patch(OFFERINGS + "/" + UUID.randomUUID())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content("{}")),
          401);
    }

    @Test
    void customersAndAdminsGet403() throws Exception {
      var pro = TestAccounts.pro(mockMvc, "Ravi");
      var offering = id(create(pro, fixed("Fix a tap", "499", 60)));

      for (var account :
          new SignedIn[] {TestAccounts.customer(mockMvc), TestAccounts.admin(mockMvc)}) {
        assertProblem(list(account), 403);
        assertProblem(create(account, fixed("Tap", "499", 60)), 403);
        assertProblem(update(account, offering, "{\"active\": false}"), 403);
      }
    }

    @Test
    void aSuspendedProGets403() throws Exception {
      var pro = TestAccounts.pro(mockMvc, "Ravi");
      jdbc.update("UPDATE accounts SET suspended_at = now() WHERE id = ?", pro.id());

      assertProblem(create(pro, fixed("Tap", "499", 60)), 403);
    }
  }

  private UUID inactiveCategory() {
    var id = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO categories (id, slug, name, active) VALUES (?, ?, ?, false)",
        id,
        "retired-" + id.toString().substring(0, 8),
        "Retired " + id);
    return id;
  }

  static String fixed(String title, String price, Integer minutes) {
    return fixed(title, price, minutes, PLUMBING);
  }

  static String fixed(String title, String price, Integer minutes, String categoryId) {
    return """
    {"categoryId": "%s", "title": "%s", "pricingType": "FIXED", "price": %s,
     "durationMinutes": %s}
    """
        .formatted(categoryId, title, price, minutes);
  }

  static String hourly(String title, String price, Integer minutes) {
    return """
    {"categoryId": "%s", "title": "%s", "pricingType": "HOURLY", "price": %s,
     "minimumDurationMinutes": %s}
    """
        .formatted(PLUMBING, title, price, minutes);
  }

  private ResultActions list(SignedIn account) throws Exception {
    return mockMvc.perform(get(OFFERINGS).header(HttpHeaders.AUTHORIZATION, account.bearer()));
  }

  private ResultActions create(SignedIn account, String body) throws Exception {
    return mockMvc.perform(
        post(OFFERINGS)
            .header(HttpHeaders.AUTHORIZATION, account.bearer())
            .contentType(MediaType.APPLICATION_JSON)
            .content(body));
  }

  private ResultActions update(SignedIn account, String offeringId, String body) throws Exception {
    return mockMvc.perform(
        patch(OFFERINGS + "/" + offeringId)
            .header(HttpHeaders.AUTHORIZATION, account.bearer())
            .contentType(MediaType.APPLICATION_JSON)
            .content(body));
  }

  private static String id(ResultActions created) throws Exception {
    return JsonPath.read(
        created.andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8), "$.id");
  }
}
