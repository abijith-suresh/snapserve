package com.snapserve.admin;

import static com.snapserve.support.TestMarketplace.BENGALURU;
import static com.snapserve.support.TestMarketplace.KOCHI;
import static com.snapserve.support.TestMarketplace.PLUMBING;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.snapserve.support.EmptyDatabaseConfig;
import com.snapserve.support.TestAccounts;
import com.snapserve.support.TestAccounts.SignedIn;
import com.snapserve.support.TestMarketplace;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.stream.Collectors;
import org.junit.jupiter.api.BeforeEach;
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

/**
 * Managing categories and cities. It changes the reference data every other test relies on, so it
 * has a database of its own.
 */
@SpringBootTest(properties = "spring.application.name=admin-catalog-test")
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(EmptyDatabaseConfig.class)
class AdminCatalogIntegrationTest {

  private static final String CATEGORIES = "/api/v1/admin/categories";
  private static final String CITIES = "/api/v1/admin/cities";

  @Autowired MockMvc mockMvc;
  @Autowired JdbcTemplate jdbc;

  TestMarketplace market;
  AdminApi admin;

  @BeforeEach
  void setUp() throws Exception {
    market = new TestMarketplace(mockMvc, jdbc);
    admin = new AdminApi(mockMvc, TestAccounts.admin(mockMvc));
  }

  @Test
  void aNewCategoryGoesLastAndItsSlugSurvivesARename() throws Exception {
    var created =
        AdminApi.body(
            admin
                .postJson(
                    CATEGORIES, "{\"name\": \"  Home   Décor \", \"description\": \"Curtains\"}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Home Décor"))
                .andExpect(jsonPath("$.slug").value("home-decor"))
                .andExpect(jsonPath("$.active").value(true))
                .andExpect(jsonPath("$.serviceCount").value(0)));
    var id = JsonPath.<String>read(created, "$.id");
    var listed = publicSlugs("categories");
    assertThat(listed.getLast()).isEqualTo("home-decor");

    admin
        .patchJson(CATEGORIES + "/" + id, "{\"name\": \"Interiors\", \"description\": \"\"}")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.name").value("Interiors"))
        .andExpect(jsonPath("$.slug").value("home-decor"))
        .andExpect(jsonPath("$.description").doesNotExist());

    // The old name is free again, but its slug is still the renamed one's.
    admin
        .postJson(CATEGORIES, "{\"name\": \"Home decor\"}")
        .andExpect(jsonPath("$.slug").value("home-decor-2"));
    // A name with nothing a URL can hold still gets a slug.
    admin
        .postJson(CATEGORIES, "{\"name\": \"पेंट\"}")
        .andExpect(jsonPath("$.slug").value("category"));
  }

  @Test
  void duplicateAndInvalidNamesAreFieldErrors() throws Exception {
    admin
        .postJson(CATEGORIES, "{\"name\": \"PLUMBING\"}")
        .andExpect(status().isConflict())
        .andExpect(
            jsonPath("$.fieldErrors.name").value("A category with this name already exists"));
    admin
        .patchJson(CATEGORIES + "/" + PLUMBING, "{\"name\": \"electrical\"}")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.fieldErrors.name").exists());
    // Re-saving its own name, in another case, is fine.
    admin
        .patchJson(CATEGORIES + "/" + PLUMBING, "{\"name\": \"Plumbing\"}")
        .andExpect(status().isOk());
    admin
        .postJson(CITIES, "{\"name\": \"kochi\"}")
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.fieldErrors.name").value("A city with this name already exists"));
    admin
        .postJson(CITIES, "{\"name\": \"  \"}")
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.fieldErrors.name").value("Enter a name"));
    admin
        .postJson(CATEGORIES, "{\"name\": \"%s\"}".formatted("a".repeat(81)))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.fieldErrors.name").exists());
    admin
        .patchJson(CATEGORIES + "/" + UUID.randomUUID(), "{\"active\": false}")
        .andExpect(status().isNotFound());
    admin
        .patchJson(CITIES + "/" + UUID.randomUUID(), "{\"active\": false}")
        .andExpect(status().isNotFound());
  }

  @Test
  void theFullOrderIsSetAtOnceAndAStaleOneIsRefused() throws Exception {
    for (var list : List.of("categories", "cities")) {
      var path = "/api/v1/admin/" + list;
      var ids = new ArrayList<>(JsonPath.<List<String>>read(admin.json(path), "$[*].id"));
      Collections.reverse(ids);

      admin.putJson(path + "/order", order(ids)).andExpect(status().isNoContent());
      assertThat(JsonPath.<List<String>>read(admin.json(path), "$[*].id")).isEqualTo(ids);

      var missingOne = ids.subList(1, ids.size());
      admin.putJson(path + "/order", order(missingOne)).andExpect(status().isConflict());
      var twice = new ArrayList<>(ids);
      twice.set(0, twice.get(1));
      admin.putJson(path + "/order", order(twice)).andExpect(status().isConflict());
      admin.putJson(path + "/order", "{}").andExpect(status().isBadRequest());
      assertThat(JsonPath.<List<String>>read(admin.json(path), "$[*].id")).isEqualTo(ids);

      Collections.reverse(ids);
      admin.putJson(path + "/order", order(ids)).andExpect(status().isNoContent());
    }
  }

  @Test
  void twoAdminsReorderingAtOnceLeaveOneOfTheTwoOrders() throws Exception {
    var ids = JsonPath.<List<String>>read(admin.json(CITIES), "$[*].id");
    var reversed = new ArrayList<>(ids);
    Collections.reverse(reversed);
    try (var pool = Executors.newFixedThreadPool(2)) {
      for (int round = 0; round < 10; round++) {
        var start = new CountDownLatch(1);
        var futures =
            List.of(ids, reversed).stream()
                .map(order ->
                    pool.submit(() -> {
                      start.await();
                      return admin
                          .putJson(CITIES + "/order", order(order))
                          .andReturn()
                          .getResponse()
                          .getStatus();
                    }))
                .toList();
        start.countDown();
        for (var future : futures) {
          assertThat(future.get(30, TimeUnit.SECONDS)).isEqualTo(204);
        }
        assertThat(JsonPath.<List<String>>read(admin.json(CITIES), "$[*].id")).isIn(ids, reversed);
      }
    }
    admin.putJson(CITIES + "/order", order(ids)).andExpect(status().isNoContent());
  }

  @Test
  void aDeactivatedCategoryIsNoLongerOfferedButWhatUsesItStays() throws Exception {
    var id =
        JsonPath.<String>read(
            AdminApi.body(admin.postJson(CATEGORIES, "{\"name\": \"Roofing\"}")), "$.id");
    var pro = market.pro("Roof Pro", "Roofer", KOCHI);
    var leak = market.fixed(pro, id, "Fix a roof leak", 900, 60);
    var booking =
        market.booking(
            market.customer(),
            pro.id(),
            leak,
            "CONFIRMED",
            Instant.parse("2030-01-07T04:30:00Z"),
            Instant.parse("2030-01-07T05:30:00Z"));

    admin
        .patchJson(CATEGORIES + "/" + id, "{\"active\": false}")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.active").value(false))
        .andExpect(jsonPath("$.serviceCount").value(1));
    admin.patchJson(CATEGORIES + "/" + id, "{\"active\": false}").andExpect(status().isOk());

    assertThat(publicSlugs("categories")).doesNotContain("roofing");
    mockMvc
        .perform(get("/api/v1/providers").param("category", "roofing"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.fieldErrors.category").exists());
    // No new services in it, but the pro's own one can still be edited, and is still shown.
    offering(pro, post("/api/v1/providers/me/offerings"), newOffering(id, "Another roof job"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.fieldErrors.categoryId").exists());
    offering(pro, patch("/api/v1/providers/me/offerings/" + leak), "{\"price\": 950}")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.category.name").value("Roofing"));
    mockMvc
        .perform(get("/api/v1/providers/" + pro.id()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.offerings[0].category.slug").value("roofing"));
    assertThat(
            jdbc.queryForObject("SELECT status FROM bookings WHERE id = ?", String.class, booking))
        .isEqualTo("CONFIRMED");

    admin.patchJson(CATEGORIES + "/" + id, "{\"active\": true}").andExpect(status().isOk());
    assertThat(publicSlugs("categories")).contains("roofing");
  }

  @Test
  void aProKeepsADeactivatedCityButNobodyCanNewlyChooseIt() throws Exception {
    var pro = market.pro("Sea Pro", "Plumber", KOCHI);
    market.fixed(pro, PLUMBING, "Fix a leaking tap", 499, 60);
    admin.patchJson(CITIES + "/" + KOCHI, "{\"active\": false}").andExpect(status().isOk());
    try {
      mockMvc
          .perform(get("/api/v1/cities"))
          .andExpect(jsonPath("$[*].slug", not(hasItem("kochi"))));
      mockMvc
          .perform(get("/api/v1/providers").param("city", "kochi"))
          .andExpect(status().isBadRequest());
      // Keeping it, with another added, saves.
      profile(pro, KOCHI, BENGALURU)
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.cities[*].slug", hasItem("kochi")));
      var other = market.pro("Hill Pro", "Plumber", BENGALURU);
      profile(other, BENGALURU, KOCHI)
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.fieldErrors.cityIds").exists());
      // Once dropped, it can't be taken back.
      profile(pro, BENGALURU).andExpect(status().isOk());
      profile(pro, BENGALURU, KOCHI).andExpect(status().isBadRequest());
    } finally {
      admin.patchJson(CITIES + "/" + KOCHI, "{\"active\": true}").andExpect(status().isOk());
    }
  }

  @Test
  void aCityCanBeAddedAndItsStateChanged() throws Exception {
    var created =
        AdminApi.body(
            admin
                .postJson(CITIES, "{\"name\": \"Navi Mumbai\", \"state\": \"Maharashtra\"}")
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.slug").value("navi-mumbai"))
                .andExpect(jsonPath("$.proCount").value(0)));
    admin
        .patchJson(CITIES + "/" + JsonPath.<String>read(created, "$.id"), "{\"state\": \"MH\"}")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.name").value("Navi Mumbai"))
        .andExpect(jsonPath("$.state").value("MH"));
  }

  private org.springframework.test.web.servlet.ResultActions profile(
      SignedIn pro, String... cityIds) throws Exception {
    var cities =
        java.util.Arrays.stream(cityIds)
            .map(id -> "\"" + id + "\"")
            .collect(Collectors.joining(","));
    return mockMvc.perform(
        put("/api/v1/providers/me/profile")
            .header(HttpHeaders.AUTHORIZATION, pro.bearer())
            .contentType(MediaType.APPLICATION_JSON)
            .content(
                """
                {"displayName": "Sea Pro", "headline": "Plumber", "bio": "Tidy.",
                 "phone": "+91 98765 43210", "cityIds": [%s]}
                """
                    .formatted(cities)));
  }

  private org.springframework.test.web.servlet.ResultActions offering(
      SignedIn pro,
      org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder request,
      String body)
      throws Exception {
    return mockMvc.perform(
        request
            .header(HttpHeaders.AUTHORIZATION, pro.bearer())
            .contentType(MediaType.APPLICATION_JSON)
            .content(body));
  }

  private static String newOffering(String categoryId, String title) {
    return """
    {"categoryId": "%s", "title": "%s", "pricingType": "FIXED", "price": 500,
     "durationMinutes": 60}
    """
        .formatted(categoryId, title);
  }

  private List<String> publicSlugs(String list) throws Exception {
    return JsonPath.read(AdminApi.body(mockMvc.perform(get("/api/v1/" + list))), "$[*].slug");
  }

  private static String order(List<String> ids) {
    return ids.stream()
        .map(id -> "\"" + id + "\"")
        .collect(Collectors.joining(",", "{\"ids\": [", "]}"));
  }
}
