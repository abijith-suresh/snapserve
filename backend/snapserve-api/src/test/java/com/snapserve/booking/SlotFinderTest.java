package com.snapserve.booking;

import static org.assertj.core.api.Assertions.assertThat;

import com.snapserve.booking.SlotFinder.Busy;
import com.snapserve.provider.WorkingHoursService.Range;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.List;
import org.junit.jupiter.api.Test;

/** The slot rules, with a fixed clock and zone. */
class SlotFinderTest {

  static final ZoneId KOLKATA = ZoneId.of("Asia/Kolkata");
  // Monday 2026-12-07.
  static final LocalDate MONDAY = LocalDate.of(2026, 12, 7);

  @Test
  void slotsStartEveryThirtyMinutesAndTheWholeJobFits() {
    var now = at(MONDAY.minusDays(1), "08:00");
    var slots = SlotFinder.freeSlots(week(range(1, "09:00", "11:00")), List.of(), KOLKATA, now, 60);

    assertThat(onDay(slots, MONDAY)).containsExactly("09:00", "09:30", "10:00");
  }

  @Test
  void theFirstSlotIsAtLeastTwoHoursAwayOnTheNextBoundary() {
    var now = at(MONDAY, "08:10");
    var slots = SlotFinder.freeSlots(week(range(1, "09:00", "13:00")), List.of(), KOLKATA, now, 30);

    // 08:10 + 2h = 10:10, so 10:30 is the first boundary at or after it.
    assertThat(onDay(slots, MONDAY)).first().isEqualTo("10:30");
  }

  @Test
  void exactlyTwoHoursAwayIsAllowed() {
    var now = at(MONDAY, "08:00");
    var slots = SlotFinder.freeSlots(week(range(1, "10:00", "11:00")), List.of(), KOLKATA, now, 30);

    assertThat(onDay(slots, MONDAY)).containsExactly("10:00", "10:30");
  }

  @Test
  void nothingBeyondThirtyDays() {
    var now = at(MONDAY, "12:00");
    var everyDay = week(1, 2, 3, 4, 5, 6, 7);
    var slots = SlotFinder.freeSlots(everyDay, List.of(), KOLKATA, now, 60);

    var limit = now.plus(SlotFinder.HORIZON);
    assertThat(slots).allMatch(slot -> !slot.isAfter(limit));
    // Day 30 at 12:00 is the very last start: it is exactly 30 days out.
    assertThat(slots).last().isEqualTo(at(MONDAY.plusDays(30), "12:00"));
    // Today, slots start at 12:00 + 2 hours; the last one-hour job starts at 16:00.
    assertThat(onDay(slots, MONDAY)).containsExactly("14:00", "14:30", "15:00", "15:30", "16:00");
  }

  @Test
  void touchingRangesJoinAndGapsSplit() {
    var hours =
        List.of(range(1, "09:00", "10:00"), range(1, "10:00", "11:00"), range(1, "12:00", "13:00"));
    var slots =
        SlotFinder.freeSlots(hours, List.of(), KOLKATA, at(MONDAY.minusDays(1), "00:00"), 90);

    // 09:00-11:00 is one stretch: a 90-minute job fits at 09:00 and 09:30. 12:00-13:00 is too
    // short.
    assertThat(onDay(slots, MONDAY)).containsExactly("09:00", "09:30");
  }

  @Test
  void aDayEndingAtMidnightBoundaryKeepsJobsInsideTheDay() {
    var hours = List.of(range(1, "22:00", "23:30"), range(2, "00:00", "01:00"));
    var slots =
        SlotFinder.freeSlots(hours, List.of(), KOLKATA, at(MONDAY.minusDays(1), "00:00"), 60);

    // A job may not run from Monday night into Tuesday morning, even though the hours touch.
    assertThat(onDay(slots, MONDAY)).containsExactly("22:00", "22:30");
    assertThat(onDay(slots, MONDAY.plusDays(1))).containsExactly("00:00");
  }

  @Test
  void bookingsBlockOverlappingStartsButNotTouchingOnes() {
    var busy = List.of(new Busy(at(MONDAY, "10:00"), at(MONDAY, "11:00")));
    var slots =
        SlotFinder.freeSlots(
            week(range(1, "09:00", "12:00")), busy, KOLKATA, at(MONDAY.minusDays(1), "08:00"), 60);

    // 09:30 would run into 10:00 and 10:30 starts inside the booking; 09:00 ends as it starts.
    assertThat(onDay(slots, MONDAY)).containsExactly("09:00", "11:00");
  }

  @Test
  void bookingsSpanningMidnightBlockBothDays() {
    var hours = List.of(range(1, "22:00", "23:30"), range(2, "00:00", "02:00"));
    var busy = List.of(new Busy(at(MONDAY, "23:00"), at(MONDAY.plusDays(1), "01:00")));
    var slots = SlotFinder.freeSlots(hours, busy, KOLKATA, at(MONDAY.minusDays(1), "00:00"), 30);

    assertThat(onDay(slots, MONDAY)).containsExactly("22:00", "22:30");
    assertThat(onDay(slots, MONDAY.plusDays(1))).containsExactly("01:00", "01:30");
  }

  @Test
  void noHoursMeansNoSlots() {
    assertThat(SlotFinder.freeSlots(List.of(), List.of(), KOLKATA, at(MONDAY, "08:00"), 60))
        .isEmpty();
  }

  @Test
  void wallClockTimesSkippedByDaylightSavingAreNotOffered() {
    // Europe/London springs forward on 2027-03-28 at 01:00 to 02:00 (a Sunday).
    var london = ZoneId.of("Europe/London");
    var sunday = LocalDate.of(2027, 3, 28);
    var hours = List.of(range(7, "00:00", "04:00"));
    var now = sunday.minusDays(1).atStartOfDay(london).toInstant();
    var slots = SlotFinder.freeSlots(hours, List.of(), london, now, 60);

    var local =
        slots.stream()
            .map(s -> LocalDateTime.ofInstant(s, london))
            .filter(t -> t.toLocalDate().equals(sunday))
            .map(t -> t.toLocalTime().toString())
            .toList();
    // 01:00 to 01:59 doesn't exist that night, so jobs starting or ending in it are left out.
    assertThat(local).containsExactly("02:00", "02:30", "03:00");
  }

  @Test
  void wallClockTimesRepeatedByDaylightSavingAreNotOffered() {
    // Europe/London falls back on 2027-10-31 (a Sunday): 01:00 to 01:59 happens twice, once in
    // BST and once in GMT, so a start or end there is ambiguous.
    var london = ZoneId.of("Europe/London");
    var sunday = LocalDate.of(2027, 10, 31);
    var hours = List.of(range(7, "00:00", "04:00"));
    var now = sunday.minusDays(1).atStartOfDay(london).toInstant();
    var slots = SlotFinder.freeSlots(hours, List.of(), london, now, 60);

    var local =
        slots.stream()
            .map(s -> LocalDateTime.ofInstant(s, london))
            .filter(t -> t.toLocalDate().equals(sunday))
            .map(t -> t.toLocalTime().toString())
            .toList();
    // 00:00 and 00:30 would end in the repeated hour, 01:00 and 01:30 start in it.
    assertThat(local).containsExactly("02:00", "02:30", "03:00");

    // isFree agrees for both readings of the repeated hour.
    for (var t = sunday.atStartOfDay(london).toInstant();
        t.isBefore(sunday.plusDays(1).atStartOfDay(london).toInstant());
        t = t.plusSeconds(30 * 60)) {
      assertThat(SlotFinder.isFree(hours, List.of(), london, now, t, 60))
          .as("%s", t)
          .isEqualTo(slots.contains(t));
    }
  }

  @Test
  void theLongestStretchJoinsTouchingRanges() {
    var hours =
        List.of(range(1, "09:00", "12:00"), range(1, "12:00", "13:30"), range(3, "08:00", "12:00"));
    assertThat(SlotFinder.longestStretchMinutes(hours)).isEqualTo(270);
    assertThat(SlotFinder.longestStretchMinutes(List.of())).isZero();
  }

  @Test
  void isFreeAgreesWithTheListForEveryCandidateStart() {
    var hours =
        List.of(
            range(1, "09:00", "12:00"),
            range(1, "12:00", "13:30"),
            range(2, "22:00", "23:30"),
            range(3, "00:00", "02:00"));
    var busy = List.of(new Busy(at(MONDAY, "10:00"), at(MONDAY, "11:00")));
    var now = at(MONDAY, "07:10");
    for (int minutes : new int[] {30, 60, 90, 240}) {
      var listed = SlotFinder.freeSlots(hours, busy, KOLKATA, now, minutes);
      // Every 15 minutes over three days, so off-grid starts are checked too.
      for (var t = at(MONDAY, "00:00"); t.isBefore(at(MONDAY.plusDays(3), "00:00")); ) {
        assertThat(SlotFinder.isFree(hours, busy, KOLKATA, now, t, minutes))
            .as("%s for %d minutes", t, minutes)
            .isEqualTo(listed.contains(t));
        t = t.plusSeconds(15 * 60);
      }
    }
  }

  @Test
  void isFreeRejectsStartsTooSoonOrTooFar() {
    var everyDay = week(1, 2, 3, 4, 5, 6, 7);
    var now = at(MONDAY, "08:00");
    assertThat(SlotFinder.isFree(everyDay, List.of(), KOLKATA, now, at(MONDAY, "09:30"), 30))
        .isFalse();
    assertThat(SlotFinder.isFree(everyDay, List.of(), KOLKATA, now, at(MONDAY, "10:00"), 30))
        .isTrue();
    assertThat(
            SlotFinder.isFree(
                everyDay, List.of(), KOLKATA, now, at(MONDAY.plusDays(31), "10:00"), 30))
        .isFalse();
  }

  private static Instant at(LocalDate date, String time) {
    return LocalDateTime.of(date, LocalTime.parse(time)).atZone(KOLKATA).toInstant();
  }

  private static Range range(int day, String start, String end) {
    return new Range(day, LocalTime.parse(start), LocalTime.parse(end));
  }

  private static List<Range> week(Range... ranges) {
    return List.of(ranges);
  }

  private static List<Range> week(int... days) {
    return java.util.Arrays.stream(days).mapToObj(d -> range(d, "09:00", "17:00")).toList();
  }

  private static List<String> onDay(List<Instant> slots, LocalDate date) {
    return slots.stream()
        .map(s -> LocalDateTime.ofInstant(s, KOLKATA))
        .filter(t -> t.toLocalDate().equals(date))
        .map(t -> t.toLocalTime().toString())
        .toList();
  }
}
