package com.snapserve.provider;

import static com.snapserve.provider.ProviderProfileIntegrationTest.assertProblem;
import static com.snapserve.support.TestMarketplace.BENGALURU;
import static com.snapserve.support.TestMarketplace.CLEANING;
import static com.snapserve.support.TestMarketplace.ELECTRICAL;
import static com.snapserve.support.TestMarketplace.KOCHI;
import static com.snapserve.support.TestMarketplace.PLUMBING;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.snapserve.support.PostgresTestConfig;
import com.snapserve.support.TestAccounts;
import com.snapserve.support.TestMarketplace;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.web.util.UriComponentsBuilder;

/**
 * Pro search over HTTP against a real Postgres: the visibility rule, every filter, paging and
 * sorting. Every test tags its pros with a word nobody else uses and searches for it, so pros made
 * by other tests in the shared database never leak in.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(PostgresTestConfig.class)
class ProviderSearchIntegrationTest {

  static final String SEARCH = "/api/v1/providers";

  @Autowired MockMvc mockMvc;
  @Autowired JdbcTemplate jdbc;
  @Autowired ProviderProfileService visibility;

  TestMarketplace market;
  String tag;

  @BeforeEach
  void setUp() {
    market = new TestMarketplace(mockMvc, jdbc);
    tag = "tag" + UUID.randomUUID().toString().replace("-", "").substring(0, 10);
  }

  @Test
  void searchListsExactlyThePublicVisibilityRuleSays() throws Exception {
    var listed = market.pro("Listed " + tag, "Plumber", KOCHI);
    market.fixed(listed, PLUMBING, "Fix a tap", 499, 60);

    // Profile done, no service yet: onboarding never completed.
    market.pro("NoService " + tag, "Plumber", KOCHI);

    // A service but no profile: onboarding never completed either.
    var noProfile = TestAccounts.pro(mockMvc, "NoProfile " + tag);
    market.fixed(noProfile, PLUMBING, "Fix a tap", 499, 60);

    // Onboarded, then paused every service.
    var paused = market.pro("Paused " + tag, "Plumber", KOCHI);
    market.pause(paused, market.fixed(paused, PLUMBING, "Fix a tap", 499, 60));

    // Onboarded, then suspended.
    var suspended = market.pro("Suspended " + tag, "Plumber", KOCHI);
    market.fixed(suspended, PLUMBING, "Fix a tap", 499, 60);
    market.suspend(suspended);

    // Paused one of two services: still listed.
    var partlyPaused = market.pro("PartlyPaused " + tag, "Plumber", KOCHI);
    market.pause(partlyPaused, market.fixed(partlyPaused, PLUMBING, "Fix a tap", 499, 60));
    market.fixed(partlyPaused, PLUMBING, "Unblock a drain", 699, 60);

    var found = ids(search("q", tag));
    assertThat(found).hasSize(2).containsExactlyInAnyOrder(listed.id(), partlyPaused.id());

    // Parity with the Java rule, for every pro this test made.
    var all = idsOfAllWithTag();
    assertThat(all).hasSize(6);
    for (var id : all) {
      assertThat(found.contains(id))
          .as("search and isPubliclyVisible agree on %s", id)
          .isEqualTo(visibility.isPubliclyVisible(id));
    }

    // Hidden pros' pages, reviews and slots are missing, not forbidden.
    for (var hidden : List.of(paused, suspended, noProfile)) {
      assertProblem(mockMvc.perform(get(SEARCH + "/" + hidden.id())), 404);
      assertProblem(mockMvc.perform(get(SEARCH + "/" + hidden.id() + "/reviews")), 404);
      assertProblem(
          mockMvc.perform(get(SEARCH + "/" + hidden.id() + "/slots?durationMinutes=60")), 404);
    }
    mockMvc.perform(get(SEARCH + "/" + listed.id())).andExpect(status().isOk());
  }

  @Test
  void categoryCityAndKeywordFiltersCombine() throws Exception {
    var ravi = market.pro("Ravi " + tag, "Licensed plumber", KOCHI);
    market.fixed(ravi, PLUMBING, "Fix a leaking tap", 499, 60);
    var meera = market.pro("Meera " + tag, "Electrician", KOCHI, BENGALURU);
    market.fixed(meera, ELECTRICAL, "Install a ceiling fan", 799, 90);
    var arun = market.pro("Arun " + tag, "Plumbing and cleaning", BENGALURU);
    market.fixed(arun, PLUMBING, "Unblock a drain", 599, 60);
    market.hourly(arun, CLEANING, "Deep clean a kitchen", 350, 120);

    assertThat(ids(search("q", tag, "category", "plumbing")))
        .containsExactlyInAnyOrder(ravi.id(), arun.id());
    assertThat(ids(search("q", tag, "city", "kochi")))
        .containsExactlyInAnyOrder(ravi.id(), meera.id());
    assertThat(ids(search("q", tag, "category", "plumbing", "city", "bengaluru")))
        .containsExactly(arun.id());
    assertThat(ids(search("q", tag, "category", "cleaning", "city", "kochi"))).isEmpty();

    // Keywords match the name, the headline or a service title, ignoring case; every word counts.
    assertThat(ids(search("q", tag + " CEILING"))).containsExactly(meera.id());
    assertThat(ids(search("q", tag + " licensed"))).containsExactly(ravi.id());
    assertThat(ids(search("q", "arun " + tag))).containsExactly(arun.id());
    assertThat(ids(search("q", tag + " kitchen drain"))).containsExactly(arun.id());
    assertThat(ids(search("q", tag + " kitchen fan"))).isEmpty();
    // A typed wildcard matches itself, not everything.
    assertThat(ids(search("q", tag + " %"))).isEmpty();
  }

  @Test
  void aPausedServiceNeitherMatchesNorCountsForItsCategory() throws Exception {
    var pro = market.pro("Sana " + tag, "Handy", KOCHI);
    market.fixed(pro, PLUMBING, "Fix a tap", 499, 60);
    market.pause(pro, market.fixed(pro, ELECTRICAL, "Rewire a switchboard", 999, 60));

    assertThat(ids(search("q", tag, "category", "electrical"))).isEmpty();
    assertThat(ids(search("q", tag + " switchboard"))).isEmpty();
    search("q", tag)
        .andExpect(jsonPath("$.items[0].categories.length()").value(1))
        .andExpect(jsonPath("$.items[0].categories[0].slug").value("plumbing"));
  }

  @Test
  void unknownFiltersAndBadPagesAreProblems() throws Exception {
    assertProblem(search("category", "astrology"), 400)
        .andExpect(jsonPath("$.fieldErrors.category").value(ProviderDirectory.UNKNOWN_CATEGORY));
    assertProblem(search("city", "atlantis"), 400)
        .andExpect(jsonPath("$.fieldErrors.city").value(ProviderDirectory.UNKNOWN_CITY));
    assertProblem(search("q", "x".repeat(101)), 400)
        .andExpect(jsonPath("$.fieldErrors.q").value(ProviderDirectory.QUERY_TOO_LONG));
    assertProblem(search("size", "49"), 400).andExpect(jsonPath("$.fieldErrors.size").exists());
    assertProblem(search("page", "-1"), 400).andExpect(jsonPath("$.fieldErrors.page").exists());
    assertProblem(search("sort", "CHEAPEST"), 400);
  }

  @Test
  void resultsArePagedInTheStandardEnvelope() throws Exception {
    for (var name : List.of("Asha", "Bala", "Chitra", "Dev", "Esha")) {
      var pro = market.pro(name + " " + tag, "Cleaner", KOCHI);
      market.fixed(pro, CLEANING, "Clean a flat", 999, 120);
    }

    var seen = new java.util.ArrayList<UUID>();
    for (int page = 0; page < 3; page++) {
      var result =
          search("q", tag, "sort", "PRICE_LOW", "size", "2", "page", String.valueOf(page))
              .andExpect(jsonPath("$.page").value(page))
              .andExpect(jsonPath("$.size").value(2))
              .andExpect(jsonPath("$.totalItems").value(5))
              .andExpect(jsonPath("$.totalPages").value(3))
              .andExpect(jsonPath("$.items.length()").value(page < 2 ? 2 : 1));
      seen.addAll(ids(result));
    }
    // Equal prices fall back to the name, so pages never repeat or skip anyone.
    assertThat(names(seen)).containsExactly("Asha", "Bala", "Chitra", "Dev", "Esha");

    search("q", tag, "size", "2", "page", "7")
        .andExpect(jsonPath("$.items").isEmpty())
        .andExpect(jsonPath("$.totalItems").value(5))
        .andExpect(jsonPath("$.totalPages").value(3));

    search("q", tag + " nobody")
        .andExpect(jsonPath("$.items").isEmpty())
        .andExpect(jsonPath("$.totalItems").value(0))
        .andExpect(jsonPath("$.totalPages").value(0));
  }

  @Test
  void sortsByPriceRatingReviewsAndRecommendation() throws Exception {
    var cheap = market.pro("Cheap " + tag, "Plumber", KOCHI);
    var cheapTap = market.fixed(cheap, PLUMBING, "Fix a tap", 299, 60);
    var pricey = market.pro("Pricey " + tag, "Plumber", KOCHI);
    var priceyTap = market.fixed(pricey, PLUMBING, "Fix a tap", 1499, 60);
    // Cheapest overall is cleaning, but within plumbing it's the 899 job.
    var mixed = market.pro("Mixed " + tag, "Plumber", KOCHI);
    var mixedTap = market.fixed(mixed, PLUMBING, "Fix a tap", 899, 60);
    market.hourly(mixed, CLEANING, "Tidy up", 199, 60);
    var fresh = market.pro("Fresh " + tag, "Plumber", KOCHI);
    var freshTap = market.fixed(fresh, PLUMBING, "Fix a tap", 999, 60);

    // Cheap: one 5. Pricey: three 5s and a 4 (4.75). Mixed: five 4s. Fresh: none.
    market.review(cheap, cheapTap, 5, "Great");
    for (int stars : new int[] {5, 5, 5, 4}) {
      market.review(pricey, priceyTap, stars, null);
    }
    for (int i = 0; i < 5; i++) {
      market.review(mixed, mixedTap, 4, null);
    }
    // A hidden review never counts.
    var hidden = market.review(fresh, freshTap, 1, "Rude");
    jdbc.update("UPDATE reviews SET hidden_at = now() WHERE id = ?", hidden);

    assertThat(names(ids(search("q", tag, "sort", "PRICE_LOW"))))
        .containsExactly("Mixed", "Cheap", "Fresh", "Pricey");
    assertThat(names(ids(search("q", tag, "sort", "PRICE_LOW", "category", "plumbing"))))
        .containsExactly("Cheap", "Mixed", "Fresh", "Pricey");
    assertThat(names(ids(search("q", tag, "sort", "PRICE_HIGH", "category", "plumbing"))))
        .containsExactly("Pricey", "Fresh", "Mixed", "Cheap");
    assertThat(names(ids(search("q", tag, "sort", "RATING"))))
        .containsExactly("Cheap", "Pricey", "Mixed", "Fresh");
    assertThat(names(ids(search("q", tag, "sort", "REVIEWS"))))
        .containsExactly("Mixed", "Pricey", "Cheap", "Fresh");
    // Recommended: a single 5 is weighed against a prior of 4, so a longer record of 5s wins;
    // Verified pros come first.
    assertThat(names(ids(search("q", tag)))).containsExactly("Pricey", "Cheap", "Mixed", "Fresh");
    market.verify(fresh);
    assertThat(names(ids(search("q", tag)))).containsExactly("Fresh", "Pricey", "Cheap", "Mixed");

    search("q", tag, "sort", "RATING", "category", "plumbing")
        .andExpect(jsonPath("$.items[1].displayName").value("Pricey " + tag))
        .andExpect(jsonPath("$.items[1].rating.average").value(4.75))
        .andExpect(jsonPath("$.items[1].rating.count").value(4))
        .andExpect(jsonPath("$.items[2].startingPrice.amount").value(899))
        .andExpect(jsonPath("$.items[2].startingPrice.pricingType").value("FIXED"))
        .andExpect(jsonPath("$.items[3].rating.count").value(0))
        .andExpect(jsonPath("$.items[3].verified").value(true));
    search("q", tag + " mixed")
        .andExpect(jsonPath("$.items[0].startingPrice.amount").value(199))
        .andExpect(jsonPath("$.items[0].startingPrice.pricingType").value("HOURLY"))
        .andExpect(jsonPath("$.items[0].categories[0].slug").value("plumbing"))
        .andExpect(jsonPath("$.items[0].categories[1].slug").value("cleaning"))
        .andExpect(jsonPath("$.items[0].cities[0].slug").value("kochi"))
        .andExpect(jsonPath("$.items[0].headline").value("Plumber"));
  }

  @Test
  void hourlyWorkIsPricedAtItsShortestBooking() throws Exception {
    // ₹300 an hour for at least 4 hours is a ₹1,200 job: dearer than a ₹499 fixed one.
    var hourly = market.pro("Hourly " + tag, "Gardener", KOCHI);
    market.hourly(hourly, CLEANING, "Garden care", 300, 240);
    var fixed = market.pro("Fixed " + tag, "Gardener", KOCHI);
    market.fixed(fixed, CLEANING, "Trim a hedge", 499, 60);

    assertThat(names(ids(search("q", tag, "sort", "PRICE_LOW"))))
        .containsExactly("Fixed", "Hourly");
    search("q", tag, "sort", "PRICE_LOW")
        .andExpect(jsonPath("$.items[0].startingPrice.amount").value(499))
        .andExpect(jsonPath("$.items[0].startingPrice.rate").doesNotExist())
        .andExpect(jsonPath("$.items[0].startingPrice.durationMinutes").value(60))
        .andExpect(jsonPath("$.items[1].startingPrice.amount").value(1200))
        .andExpect(jsonPath("$.items[1].startingPrice.rate").value(300))
        .andExpect(jsonPath("$.items[1].startingPrice.durationMinutes").value(240))
        .andExpect(jsonPath("$.items[1].startingPrice.pricingType").value("HOURLY"));
  }

  @Test
  void bookableProsComeFirstInRecommended() throws Exception {
    // Verified with a strong record, but no working hours: listed, not bookable.
    var star = market.pro("Star " + tag, "Plumber", KOCHI);
    var job = market.fixed(star, PLUMBING, "Fix a tap", 499, 60);
    market.verify(star);
    for (int i = 0; i < 3; i++) {
      market.review(star, job, 5, null);
    }
    var ready = market.pro("Ready " + tag, "Plumber", KOCHI);
    market.fixed(ready, PLUMBING, "Fix a tap", 499, 60);
    market.hours(ready, "[{\"dayOfWeek\": 1, \"start\": \"09:00\", \"end\": \"17:00\"}]");

    assertThat(names(ids(search("q", tag)))).containsExactly("Ready", "Star");
    search("q", tag)
        .andExpect(jsonPath("$.items[0].bookable").value(true))
        .andExpect(jsonPath("$.items[1].bookable").value(false));
    // Other sorts ignore it.
    assertThat(names(ids(search("q", tag, "sort", "RATING")))).containsExactly("Star", "Ready");
  }

  private ResultActions search(String... params) throws Exception {
    var uri = UriComponentsBuilder.fromPath(SEARCH);
    for (int i = 0; i < params.length; i += 2) {
      uri.queryParam(params[i], params[i + 1]);
    }
    return mockMvc.perform(get(uri.encode().build().toUri()));
  }

  private static List<UUID> ids(ResultActions result) throws Exception {
    List<String> ids =
        JsonPath.read(
            result.andReturn().getResponse().getContentAsString(StandardCharsets.UTF_8),
            "$.items[*].id");
    return ids.stream().map(UUID::fromString).toList();
  }

  private List<String> names(List<UUID> ids) {
    return ids.stream()
        .map(id ->
            jdbc.queryForObject("SELECT display_name FROM accounts WHERE id = ?", String.class, id)
                .replace(" " + tag, ""))
        .toList();
  }

  private List<UUID> idsOfAllWithTag() {
    return jdbc.queryForList(
        "SELECT id FROM accounts WHERE display_name LIKE ?", UUID.class, "% " + tag);
  }
}
