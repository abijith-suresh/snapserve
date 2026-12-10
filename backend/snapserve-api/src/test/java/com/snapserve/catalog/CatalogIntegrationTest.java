package com.snapserve.catalog;

import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.snapserve.support.PostgresTestConfig;
import com.snapserve.support.TestAccounts;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/** The public catalog endpoints, against the seeded baseline and rows each test adds. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(PostgresTestConfig.class)
class CatalogIntegrationTest {

  @Autowired MockMvc mockMvc;
  @Autowired JdbcTemplate jdbc;

  @Test
  void categoriesArePublicAndInDisplayOrder() throws Exception {
    mockMvc
        .perform(get("/api/v1/categories"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[0].slug").value("plumbing"))
        .andExpect(jsonPath("$[0].name").value("Plumbing"))
        .andExpect(jsonPath("$[0].description").value("Leaks, taps, drains, fittings"))
        .andExpect(jsonPath("$[0].id").value("10000000-0000-4000-8000-000000000001"))
        .andExpect(jsonPath("$[1].slug").value("electrical"))
        .andExpect(jsonPath("$[7].slug").value("pest-control"));
  }

  @Test
  void inactiveCategoriesAreLeftOut() throws Exception {
    var slug = "retired-" + UUID.randomUUID().toString().substring(0, 8);
    jdbc.update(
        "INSERT INTO categories (slug, name, sort_order, active) VALUES (?, ?, 1, false)",
        slug,
        slug);

    mockMvc
        .perform(get("/api/v1/categories"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[*].slug", not(hasItem(slug))));
  }

  @Test
  void citiesArePublicActiveOnlyAndInDisplayOrder() throws Exception {
    var slug = "ghost-town-" + UUID.randomUUID().toString().substring(0, 8);
    jdbc.update(
        "INSERT INTO cities (slug, name, sort_order, active) VALUES (?, ?, 1, false)", slug, slug);

    mockMvc
        .perform(get("/api/v1/cities"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$[0].slug").value("bengaluru"))
        .andExpect(jsonPath("$[0].name").value("Bengaluru"))
        .andExpect(jsonPath("$[0].state").value("Karnataka"))
        .andExpect(jsonPath("$[6].slug").value("pune"))
        .andExpect(jsonPath("$[*].slug", not(hasItem(slug))));
  }

  @Test
  void signedInAccountsCanReadTheCatalogToo() throws Exception {
    var customer = TestAccounts.customer(mockMvc);
    mockMvc
        .perform(get("/api/v1/cities").header(HttpHeaders.AUTHORIZATION, customer.bearer()))
        .andExpect(status().isOk());
  }
}
