package com.snapserve.provider;

import static com.snapserve.provider.ProviderProfileIntegrationTest.assertProblem;
import static com.snapserve.support.TestMarketplace.BENGALURU;
import static com.snapserve.support.TestMarketplace.CLEANING;
import static com.snapserve.support.TestMarketplace.KOCHI;
import static com.snapserve.support.TestMarketplace.PLUMBING;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.snapserve.support.PostgresTestConfig;
import com.snapserve.support.TestMarketplace;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.temporal.ChronoUnit;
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

/** A pro's public page, reviews and free slots over HTTP, anonymously, against a real Postgres. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(PostgresTestConfig.class)
class PublicProviderIntegrationTest {

  static final String PROVIDERS = "/api/v1/providers/";
  static final ZoneId ZONE = ZoneId.of("Asia/Kolkata");

  @Autowired MockMvc mockMvc;
  @Autowired JdbcTemplate jdbc;

  TestMarketplace market;

  @BeforeEach
  void setUp() {
    market = new TestMarketplace(mockMvc, jdbc);
  }

  @Test
  void thePublicPageShowsTheProActiveServicesAndRatings() throws Exception {
    var pro = market.pro("Ravi Kumar", "Licensed plumber", KOCHI, BENGALURU);
    var tap = market.fixed(pro, PLUMBING, "Fix a leaking tap", 499, 60);
    market.hourly(pro, CLEANING, "Deep clean a kitchen", 350, 120);
    market.pause(pro, market.fixed(pro, PLUMBING, "Paused job", 999, 60));
    market.review(pro, tap, 5, "Quick and tidy");
    market.review(pro, tap, 4, null);
    var hidden = market.review(pro, tap, 1, "Spam");
    jdbc.update("UPDATE reviews SET hidden_at = now() WHERE id = ?", hidden);

    mockMvc
        .perform(get(PROVIDERS + pro.id()))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.displayName").value("Ravi Kumar"))
        .andExpect(jsonPath("$.headline").value("Licensed plumber"))
        .andExpect(jsonPath("$.bio").value("Careful, tidy work."))
        .andExpect(jsonPath("$.yearsExperience").value(7))
        .andExpect(jsonPath("$.photoUrl").value(nullValue()))
        .andExpect(jsonPath("$.verified").value(false))
        .andExpect(jsonPath("$.memberSince").exists())
        .andExpect(jsonPath("$.phone").doesNotExist())
        .andExpect(jsonPath("$.cities[0].slug").value("bengaluru"))
        .andExpect(jsonPath("$.cities[1].slug").value("kochi"))
        .andExpect(jsonPath("$.offerings.length()").value(2))
        .andExpect(jsonPath("$.offerings[0].title").value("Fix a leaking tap"))
        .andExpect(jsonPath("$.offerings[0].durationMinutes").value(60))
        .andExpect(jsonPath("$.offerings[1].pricingType").value("HOURLY"))
        .andExpect(jsonPath("$.offerings[1].minimumDurationMinutes").value(120))
        .andExpect(jsonPath("$.offerings[1].category.slug").value("cleaning"))
        .andExpect(jsonPath("$.rating.count").value(2))
        .andExpect(jsonPath("$.rating.average").value(4.5))
        .andExpect(jsonPath("$.rating.distribution[0].stars").value(5))
        .andExpect(jsonPath("$.rating.distribution[0].count").value(1))
        .andExpect(jsonPath("$.rating.distribution[1].count").value(1))
        .andExpect(jsonPath("$.rating.distribution[4].stars").value(1))
        .andExpect(jsonPath("$.rating.distribution[4].count").value(0))
        .andExpect(jsonPath("$.bookable").value(false))
        .andExpect(jsonPath("$.timeZone").value("Asia/Kolkata"));
  }

  @Test
  void aNewProHasAnEmptyRatingAndNoReviews() throws Exception {
    var pro = market.pro("Meera Nair", "Electrician", KOCHI);
    market.fixed(pro, PLUMBING, "Fix a switch", 299, 30);

    mockMvc
        .perform(get(PROVIDERS + pro.id()))
        .andExpect(jsonPath("$.rating.count").value(0))
        .andExpect(jsonPath("$.rating.average").value(nullValue()));
    mockMvc
        .perform(get(PROVIDERS + pro.id() + "/reviews"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.items").isEmpty())
        .andExpect(jsonPath("$.totalItems").value(0));
  }

  @Test
  void reviewsComeNewestFirstWithRepliesAndShortNames() throws Exception {
    var pro = market.pro("Arun Das", "Plumber", KOCHI);
    var tap = market.fixed(pro, PLUMBING, "Fix a tap", 499, 60);
    var first = market.review(pro, tap, 3, "Late, but fixed it");
    jdbc.update("UPDATE reviews SET created_at = now() - interval '2 days' WHERE id = ?", first);
    jdbc.update(
        "INSERT INTO review_replies (review_id, provider_id, body) VALUES (?, ?, ?)",
        first,
        pro.id(),
        "Sorry about the traffic");
    market.review(pro, tap, 5, "Great");
    var hidden = market.review(pro, tap, 1, "Abuse");
    jdbc.update("UPDATE reviews SET hidden_at = now() WHERE id = ?", hidden);

    mockMvc
        .perform(get(PROVIDERS + pro.id() + "/reviews?size=1"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.totalItems").value(2))
        .andExpect(jsonPath("$.totalPages").value(2))
        .andExpect(jsonPath("$.items[0].rating").value(5))
        .andExpect(jsonPath("$.items[0].authorName").value("Asha R."))
        .andExpect(jsonPath("$.items[0].reply").value(nullValue()));
    mockMvc
        .perform(get(PROVIDERS + pro.id() + "/reviews?size=1&page=1"))
        .andExpect(jsonPath("$.items[0].comment").value("Late, but fixed it"))
        .andExpect(jsonPath("$.items[0].reply.body").value("Sorry about the traffic"));
    assertProblem(mockMvc.perform(get(PROVIDERS + pro.id() + "/reviews?size=21")), 400);
  }

  @Test
  void unknownProsAreNotFound() throws Exception {
    assertProblem(mockMvc.perform(get(PROVIDERS + UUID.randomUUID())), 404);
    // Public routes only take a UUID, so any other segment is an unknown, private path.
    assertProblem(mockMvc.perform(get(PROVIDERS + "not-a-uuid")), 401);
    assertProblem(mockMvc.perform(get(PROVIDERS + "stats")), 401);
    assertProblem(mockMvc.perform(get(PROVIDERS + "not-a-uuid/reviews")), 401);
    assertProblem(mockMvc.perform(get(PROVIDERS + UUID.randomUUID() + "/reviews")), 404);
    assertProblem(
        mockMvc.perform(get(PROVIDERS + UUID.randomUUID() + "/slots?durationMinutes=60")), 404);
  }

  @Test
  void slotsFollowWorkingHoursAndSkipBusyTimes() throws Exception {
    var pro = market.pro("Kiran Rao", "Electrician", KOCHI);
    var job = market.fixed(pro, PLUMBING, "Fix a socket", 499, 60);

    mockMvc
        .perform(get(PROVIDERS + pro.id() + "/slots?durationMinutes=60"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.bookable").value(false))
        .andExpect(jsonPath("$.longestStretchMinutes").value(0))
        .andExpect(jsonPath("$.days").isEmpty());

    market.hours(
        pro,
        "["
            + String.join(
                ",",
                List.of(1, 2, 3, 4, 5, 6, 7).stream()
                    .map(d ->
                        "{\"dayOfWeek\": %d, \"start\": \"09:00\", \"end\": \"12:00\"}"
                            .formatted(d))
                    .toList())
            + "]");
    mockMvc.perform(get(PROVIDERS + pro.id())).andExpect(jsonPath("$.bookable").value(true));

    // A day well inside the window: 09:00 to 12:00 fits 09:00, 09:30, 10:00, 10:30, 11:00.
    var day = ZonedDateTime.now(ZONE).plusDays(5).truncatedTo(ChronoUnit.DAYS);
    var nine = day.withHour(9).toInstant();
    var tenThirty = day.withHour(10).withMinute(30).toInstant();
    assertThat(startsOn(pro.id(), 60, day)).hasSize(5).first().isEqualTo(nine);

    // A requested 10:00-11:00 and a cancelled 9:00-10:00 booking: only the first blocks time.
    var customer = market.customer();
    market.booking(
        customer,
        pro.id(),
        job,
        "REQUESTED",
        day.withHour(10).toInstant(),
        day.withHour(11).toInstant());
    market.booking(customer, pro.id(), job, "CANCELLED", nine, nine.plus(Duration.ofHours(1)));
    assertThat(startsOn(pro.id(), 60, day)).containsExactly(nine, day.withHour(11).toInstant());
    assertThat(startsOn(pro.id(), 30, day))
        .containsExactly(
            nine,
            day.withHour(9).withMinute(30).toInstant(),
            day.withHour(11).toInstant(),
            day.withHour(11).withMinute(30).toInstant());
    assertThat(startsOn(pro.id(), 60, day)).doesNotContain(tenThirty);

    // A job longer than any stretch has no slots at all, and the response says why.
    mockMvc
        .perform(get(PROVIDERS + pro.id() + "/slots?durationMinutes=240"))
        .andExpect(jsonPath("$.bookable").value(true))
        .andExpect(jsonPath("$.longestStretchMinutes").value(180))
        .andExpect(jsonPath("$.days").isEmpty());

    assertProblem(mockMvc.perform(get(PROVIDERS + pro.id() + "/slots?durationMinutes=45")), 400)
        .andExpect(jsonPath("$.fieldErrors.durationMinutes").exists());
    assertProblem(mockMvc.perform(get(PROVIDERS + pro.id() + "/slots")), 400);
  }

  private List<Instant> startsOn(UUID providerId, int minutes, ZonedDateTime day) throws Exception {
    var json =
        mockMvc
            .perform(get(PROVIDERS + providerId + "/slots?durationMinutes=" + minutes))
            .andExpect(status().isOk())
            .andExpect(jsonPath("$.timeZone").value("Asia/Kolkata"))
            .andExpect(jsonPath("$.durationMinutes").value(minutes))
            .andReturn()
            .getResponse()
            .getContentAsString(StandardCharsets.UTF_8);
    List<String> starts =
        JsonPath.read(json, "$.days[?(@.date == '" + day.toLocalDate() + "')].starts[*]");
    return starts.stream().map(Instant::parse).toList();
  }
}
