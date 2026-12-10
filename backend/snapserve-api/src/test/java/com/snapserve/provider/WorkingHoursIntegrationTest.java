package com.snapserve.provider;

import static com.snapserve.provider.ProviderProfileIntegrationTest.assertProblem;
import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.snapserve.support.PostgresTestConfig;
import com.snapserve.support.TestAccounts;
import com.snapserve.support.TestAccounts.SignedIn;
import java.time.LocalTime;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/**
 * A pro's weekly working hours over HTTP, against a real Postgres: saving and reading back, several
 * ranges a day, every rejection, whole-week replacement, and who may call it.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(PostgresTestConfig.class)
class WorkingHoursIntegrationTest {

  static final String HOURS = "/api/v1/providers/me/working-hours";

  @Autowired MockMvc mockMvc;
  @Autowired WorkingHoursService workingHours;

  @Test
  void aNewProHasNoHoursAndCannotBeBooked() throws Exception {
    var pro = TestAccounts.pro(mockMvc, "Ravi");

    read(pro)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.timeZone").value("Asia/Kolkata"))
        .andExpect(jsonPath("$.intervals").isEmpty())
        .andExpect(jsonPath("$.bookable").value(false));
    assertThat(workingHours.hasWorkingHours(pro.id())).isFalse();
    assertThat(workingHours.isBookable(pro.id())).isFalse();
  }

  @Test
  void aWeekIsSavedSortedAndReadBack() throws Exception {
    var pro = TestAccounts.pro(mockMvc, "Ravi");

    save(
            pro,
            """
            {"intervals": [
              {"dayOfWeek": 3, "start": "14:00", "end": "18:30"},
              {"dayOfWeek": 1, "start": "09:00", "end": "17:00"},
              {"dayOfWeek": 3, "start": "08:30", "end": "12:00"}
            ]}
            """)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.intervals.length()").value(3))
        .andExpect(jsonPath("$.intervals[0].dayOfWeek").value(1))
        .andExpect(jsonPath("$.intervals[1].start").value("08:30"))
        .andExpect(jsonPath("$.intervals[2].end").value("18:30"));

    read(pro)
        .andExpect(jsonPath("$.intervals.length()").value(3))
        .andExpect(jsonPath("$.intervals[0].start").value("09:00"))
        .andExpect(jsonPath("$.intervals[2].start").value("14:00"));
    assertThat(workingHours.hours(pro.id()))
        .containsExactly(
            new WorkingHoursService.Range(1, LocalTime.of(9, 0), LocalTime.of(17, 0)),
            new WorkingHoursService.Range(3, LocalTime.of(8, 30), LocalTime.of(12, 0)),
            new WorkingHoursService.Range(3, LocalTime.of(14, 0), LocalTime.of(18, 30)));
  }

  @Test
  void savingReplacesTheWholeWeek() throws Exception {
    var pro = TestAccounts.pro(mockMvc, "Ravi");
    save(pro, week(1, "09:00", "17:00")).andExpect(status().isOk());

    // The same start time again would trip the unique key if old rows weren't removed first.
    save(pro, week(1, "09:00", "13:00")).andExpect(status().isOk());
    read(pro)
        .andExpect(jsonPath("$.intervals.length()").value(1))
        .andExpect(jsonPath("$.intervals[0].end").value("13:00"));

    save(pro, "{\"intervals\": []}")
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.intervals").isEmpty())
        .andExpect(jsonPath("$.bookable").value(false));
    assertThat(workingHours.hasWorkingHours(pro.id())).isFalse();
  }

  @Test
  void rangesTouchingEndToStartAreAllowed() throws Exception {
    var pro = TestAccounts.pro(mockMvc, "Ravi");

    save(
            pro,
            """
            {"intervals": [{"dayOfWeek": 2, "start": "09:00", "end": "12:00"},
                           {"dayOfWeek": 2, "start": "12:00", "end": "15:00"}]}
            """)
        .andExpect(status().isOk());
  }

  @Test
  void overlappingRangesOnTheSameDayAreRejected() throws Exception {
    var pro = TestAccounts.pro(mockMvc, "Ravi");

    assertProblem(
            save(
                pro,
                """
                {"intervals": [{"dayOfWeek": 2, "start": "09:00", "end": "13:00"},
                               {"dayOfWeek": 4, "start": "09:00", "end": "13:00"},
                               {"dayOfWeek": 2, "start": "12:30", "end": "16:00"}]}
                """),
            400)
        .andExpect(jsonPath("$.fieldErrors['intervals[2]']").value(WorkingHoursService.OVERLAP))
        .andExpect(jsonPath("$.fieldErrors['intervals[0]']").doesNotExist())
        .andExpect(jsonPath("$.fieldErrors['intervals[1]']").doesNotExist());
    read(pro).andExpect(jsonPath("$.intervals").isEmpty());
  }

  @Test
  void aRangeInsideAnotherIsRejectedEvenWhenListedFirst() throws Exception {
    var pro = TestAccounts.pro(mockMvc, "Ravi");

    assertProblem(
            save(
                pro,
                """
                {"intervals": [{"dayOfWeek": 5, "start": "10:00", "end": "11:00"},
                               {"dayOfWeek": 5, "start": "09:00", "end": "17:00"}]}
                """),
            400)
        .andExpect(jsonPath("$.fieldErrors['intervals[0]']").value(WorkingHoursService.OVERLAP));
  }

  @Test
  void invertedAndEmptyRangesAreRejected() throws Exception {
    var pro = TestAccounts.pro(mockMvc, "Ravi");

    assertProblem(
            save(
                pro,
                """
                {"intervals": [{"dayOfWeek": 1, "start": "17:00", "end": "09:00"},
                               {"dayOfWeek": 1, "start": "10:00", "end": "10:00"}]}
                """),
            400)
        .andExpect(jsonPath("$.fieldErrors['intervals[0]']").value(WorkingHoursService.INVERTED))
        .andExpect(jsonPath("$.fieldErrors['intervals[1]']").value(WorkingHoursService.INVERTED));
  }

  @Test
  void timesMustBeOnThirtyMinuteSteps() throws Exception {
    var pro = TestAccounts.pro(mockMvc, "Ravi");

    assertProblem(save(pro, week(1, "09:15", "17:00")), 400)
        .andExpect(jsonPath("$.fieldErrors['intervals[0]']").value(WorkingHoursService.STEPS));
    assertProblem(save(pro, week(1, "09:00", "17:45")), 400)
        .andExpect(jsonPath("$.fieldErrors['intervals[0]']").value(WorkingHoursService.STEPS));
  }

  @Test
  void malformedRangesAreRejectedPerRange() throws Exception {
    var pro = TestAccounts.pro(mockMvc, "Ravi");

    assertProblem(
            save(
                pro,
                """
                {"intervals": [{"dayOfWeek": 0, "start": "09:00", "end": "10:00"},
                               {"dayOfWeek": 8, "start": "09:00", "end": "10:00"},
                               {"dayOfWeek": null, "start": "09:00", "end": "10:00"},
                               {"dayOfWeek": 1, "start": "9am", "end": "10:00"},
                               {"dayOfWeek": 1, "start": "09:00", "end": "25:00"},
                               {"dayOfWeek": 1, "start": "09:00"},
                               null]}
                """),
            400)
        .andExpect(jsonPath("$.fieldErrors['intervals[0]']").value(WorkingHoursService.BAD_DAY))
        .andExpect(jsonPath("$.fieldErrors['intervals[1]']").value(WorkingHoursService.BAD_DAY))
        .andExpect(jsonPath("$.fieldErrors['intervals[2]']").value(WorkingHoursService.BAD_DAY))
        .andExpect(jsonPath("$.fieldErrors['intervals[3]']").value(WorkingHoursService.BAD_TIME))
        .andExpect(jsonPath("$.fieldErrors['intervals[4]']").value(WorkingHoursService.BAD_TIME))
        .andExpect(jsonPath("$.fieldErrors['intervals[5]']").value(WorkingHoursService.BAD_TIME))
        .andExpect(jsonPath("$.fieldErrors['intervals[6]']").value(WorkingHoursService.BAD_DAY));
    assertProblem(save(pro, "{}"), 400)
        .andExpect(
            jsonPath("$.fieldErrors.intervals").value(WorkingHoursService.INTERVALS_REQUIRED));
  }

  @Test
  void aDayHasAtMostSixRanges() throws Exception {
    var pro = TestAccounts.pro(mockMvc, "Ravi");
    var ranges = new StringBuilder();
    for (int i = 0; i < 7; i++) {
      ranges.append(i == 0 ? "" : ",");
      ranges.append(
          "{\"dayOfWeek\": 1, \"start\": \"%02d:00\", \"end\": \"%02d:30\"}"
              .formatted(8 + i, 8 + i));
    }

    assertProblem(save(pro, "{\"intervals\": [" + ranges + "]}"), 400)
        .andExpect(jsonPath("$.fieldErrors['intervals[6]']").value("Use at most 6 ranges a day"));
  }

  @Test
  void aListedProIsBookableOnlyWhileTheyHaveHours() throws Exception {
    var pro = TestAccounts.pro(mockMvc, "Ravi");
    mockMvc
        .perform(
            put("/api/v1/providers/me/profile")
                .header(HttpHeaders.AUTHORIZATION, pro.bearer())
                .contentType(MediaType.APPLICATION_JSON)
                .content(
                    ProviderProfileIntegrationTest.validBody(
                        "Ravi", "[\"%s\"]".formatted(ProviderProfileIntegrationTest.BENGALURU))))
        .andExpect(status().isOk());
    mockMvc
        .perform(
            post("/api/v1/providers/me/offerings")
                .header(HttpHeaders.AUTHORIZATION, pro.bearer())
                .contentType(MediaType.APPLICATION_JSON)
                .content(OfferingIntegrationTest.fixed("Fix a tap", "499", 60)))
        .andExpect(status().isCreated());

    // Listed, but with no hours there is nothing to book.
    assertThat(workingHours.isBookable(pro.id())).isFalse();
    read(pro).andExpect(jsonPath("$.bookable").value(false));

    save(pro, week(1, "09:00", "17:00")).andExpect(jsonPath("$.bookable").value(true));
    assertThat(workingHours.isBookable(pro.id())).isTrue();

    save(pro, "{\"intervals\": []}").andExpect(jsonPath("$.bookable").value(false));
    assertThat(workingHours.isBookable(pro.id())).isFalse();
  }

  @Test
  void hoursAloneDontListAProWhoHasNotFinishedOnboarding() throws Exception {
    var pro = TestAccounts.pro(mockMvc, "Ravi");

    save(pro, week(1, "09:00", "17:00")).andExpect(jsonPath("$.bookable").value(false));
    assertThat(workingHours.hasWorkingHours(pro.id())).isTrue();
    assertThat(workingHours.isBookable(pro.id())).isFalse();
  }

  @Test
  void hoursAreKeptPerPro() throws Exception {
    var ravi = TestAccounts.pro(mockMvc, "Ravi");
    var meera = TestAccounts.pro(mockMvc, "Meera");

    save(ravi, week(1, "09:00", "17:00")).andExpect(status().isOk());

    read(meera).andExpect(jsonPath("$.intervals").isEmpty());
    save(meera, week(2, "10:00", "12:00")).andExpect(status().isOk());
    read(ravi)
        .andExpect(jsonPath("$.intervals.length()").value(1))
        .andExpect(jsonPath("$.intervals[0].dayOfWeek").value(1));
  }

  @Test
  void onlyProsMayUseTheirHours() throws Exception {
    var customer = TestAccounts.customer(mockMvc);

    assertProblem(read(customer), 403);
    assertProblem(save(customer, week(1, "09:00", "17:00")), 403);
    mockMvc.perform(get(HOURS)).andExpect(status().isUnauthorized());
    mockMvc
        .perform(
            put(HOURS).contentType(MediaType.APPLICATION_JSON).content(week(1, "09:00", "17:00")))
        .andExpect(status().isUnauthorized());
  }

  private ResultActions read(SignedIn who) throws Exception {
    return mockMvc.perform(get(HOURS).header(HttpHeaders.AUTHORIZATION, who.bearer()));
  }

  private ResultActions save(SignedIn who, String body) throws Exception {
    return mockMvc.perform(
        put(HOURS)
            .header(HttpHeaders.AUTHORIZATION, who.bearer())
            .contentType(MediaType.APPLICATION_JSON)
            .content(body));
  }

  private static String week(int day, String start, String end) {
    return """
    {"intervals": [{"dayOfWeek": %d, "start": "%s", "end": "%s"}]}
    """
        .formatted(day, start, end);
  }
}
