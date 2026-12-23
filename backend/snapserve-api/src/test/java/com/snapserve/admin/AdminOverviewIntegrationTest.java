package com.snapserve.admin;

import static com.snapserve.support.TestMarketplace.KOCHI;
import static com.snapserve.support.TestMarketplace.PLUMBING;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.snapserve.support.EmptyDatabaseConfig;
import com.snapserve.support.TestAccounts;
import com.snapserve.support.TestMarketplace;
import java.time.Instant;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

/** The overview's numbers, counted exactly, so it needs a database nothing else writes to. */
@SpringBootTest(properties = "spring.application.name=admin-overview-test")
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(EmptyDatabaseConfig.class)
class AdminOverviewIntegrationTest {

  @Autowired MockMvc mockMvc;
  @Autowired JdbcTemplate jdbc;

  @Test
  void itCountsAccountsBookingsCategoriesAndWhatNeedsAttention() throws Exception {
    var market = new TestMarketplace(mockMvc, jdbc);
    var admin = new AdminApi(mockMvc, TestAccounts.admin(mockMvc));
    var pro = market.pro("Ravi Kumar", "Licensed plumber", KOCHI);
    var tap = market.fixed(pro, PLUMBING, "Fix a leaking tap", 499, 60);
    market.underReview(pro);
    var suspended = TestAccounts.customer(mockMvc);
    market.suspend(suspended);
    var review = market.review(pro, tap, 1, "Bad");
    var start = Instant.parse("2030-01-07T04:30:00Z");
    market.booking(market.customer(), pro.id(), tap, "REQUESTED", start, start.plusSeconds(3600));
    admin.put_("/api/v1/admin/reviews/" + review + "/hidden").andExpect(status().isNoContent());

    admin
        .get_("/api/v1/admin/overview")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.accounts[0].role").value("CUSTOMER"))
        .andExpect(jsonPath("$.accounts[0].total").value(3))
        .andExpect(jsonPath("$.accounts[0].suspended").value(1))
        .andExpect(jsonPath("$.accounts[1].total").value(1))
        .andExpect(jsonPath("$.accounts[2].total").value(1))
        .andExpect(jsonPath("$.bookings[0].status").value("REQUESTED"))
        .andExpect(jsonPath("$.bookings[0].count").value(1))
        .andExpect(jsonPath("$.bookings[1].count").value(0))
        .andExpect(jsonPath("$.bookings[5].status").value("COMPLETED"))
        .andExpect(jsonPath("$.bookings[5].count").value(1))
        .andExpect(jsonPath("$.topCategories.length()").value(1))
        .andExpect(jsonPath("$.topCategories[0].slug").value("plumbing"))
        .andExpect(jsonPath("$.topCategories[0].name").value("Plumbing"))
        .andExpect(jsonPath("$.topCategories[0].bookings").value(2))
        .andExpect(jsonPath("$.prosWaiting").value(1))
        .andExpect(jsonPath("$.hiddenReviews").value(1));
  }
}
