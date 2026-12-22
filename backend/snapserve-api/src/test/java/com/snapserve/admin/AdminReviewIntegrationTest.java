package com.snapserve.admin;

import static com.snapserve.support.TestMarketplace.KOCHI;
import static com.snapserve.support.TestMarketplace.PLUMBING;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.snapserve.support.PostgresTestConfig;
import com.snapserve.support.TestAccounts;
import com.snapserve.support.TestAccounts.SignedIn;
import com.snapserve.support.TestMarketplace;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/** Hiding and unhiding reviews, and what that does to a pro's rating. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(PostgresTestConfig.class)
class AdminReviewIntegrationTest {

  private static final String REVIEWS = "/api/v1/admin/reviews";

  @Autowired MockMvc mockMvc;
  @Autowired JdbcTemplate jdbc;

  @Test
  void hidingAReviewTakesItOutOfTheRatingAtOnceAndUnhidingPutsItBack() throws Exception {
    var market = new TestMarketplace(mockMvc, jdbc);
    var adminAccount = TestAccounts.admin(mockMvc);
    var admin = new AdminApi(mockMvc, adminAccount);
    var pro = market.pro("Ravi Kumar", "Licensed plumber", KOCHI);
    var tap = market.fixed(pro, PLUMBING, "Fix a leaking tap", 499, 60);
    market.review(pro, tap, 5, "Lovely");
    var abusive = market.review(pro, tap, 1, "Rude words");
    var path = REVIEWS + "/" + abusive + "/hidden";
    assertRating(pro, 3.0, 2);

    admin.put_(path).andExpect(status().isNoContent());
    assertRating(pro, 5.0, 1);
    mockMvc
        .perform(get("/api/v1/providers/" + pro.id() + "/reviews"))
        .andExpect(jsonPath("$.totalItems").value(1));
    var hiddenAt = hiddenAt(abusive);
    assertThat(
            jdbc.queryForObject("SELECT hidden_by FROM reviews WHERE id = ?", UUID.class, abusive))
        .isEqualTo(adminAccount.id());

    // Again: harmless, and the first record is kept.
    admin.put_(path).andExpect(status().isNoContent());
    assertThat(hiddenAt(abusive)).isEqualTo(hiddenAt);

    // It is the newest review in the database, so it heads both lists that include it.
    var hidden = admin.json(REVIEWS + "?visibility=HIDDEN");
    assertThat(JsonPath.<String>read(hidden, "$.items[0].id")).isEqualTo(abusive.toString());
    assertThat(JsonPath.<String>read(hidden, "$.items[0].proName")).isEqualTo("Ravi Kumar");
    assertThat(JsonPath.<String>read(hidden, "$.items[0].customerName")).isEqualTo("Asha Rao");
    assertThat(JsonPath.<String>read(hidden, "$.items[0].hiddenByName")).isEqualTo("Test Admin");
    assertThat(JsonPath.<String>read(admin.json(REVIEWS), "$.items[0].id"))
        .isEqualTo(abusive.toString());
    assertThat(
            JsonPath.<List<String>>read(
                admin.json(REVIEWS + "?visibility=VISIBLE&size=50"), "$.items[*].id"))
        .doesNotContain(abusive.toString());

    admin.delete_(path).andExpect(status().isNoContent());
    admin.delete_(path).andExpect(status().isNoContent());
    assertRating(pro, 3.0, 2);
    assertThat(hiddenAt(abusive)).isNull();

    admin.put_(REVIEWS + "/" + UUID.randomUUID() + "/hidden").andExpect(status().isNotFound());
    admin.delete_(REVIEWS + "/" + UUID.randomUUID() + "/hidden").andExpect(status().isNotFound());
    admin.get_(REVIEWS + "?visibility=SOMETIMES").andExpect(status().isBadRequest());
    admin.get_(REVIEWS + "?size=51").andExpect(status().isBadRequest());
  }

  private void assertRating(SignedIn pro, double average, int count) throws Exception {
    mockMvc
        .perform(get("/api/v1/providers/" + pro.id()))
        .andExpect(jsonPath("$.rating.average").value(average))
        .andExpect(jsonPath("$.rating.count").value(count));
  }

  private Object hiddenAt(UUID reviewId) {
    return jdbc.queryForMap("SELECT hidden_at FROM reviews WHERE id = ?", reviewId)
        .get("hidden_at");
  }
}
