package com.snapserve.demo;

import com.snapserve.provider.WorkingHoursService.Range;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * Turns "about three days from now, around 10:00" into a real start time: inside the pro's working
 * hours, on a 30-minute boundary, and overlapping nothing already placed for the pro or the
 * customer. A past job only moves further back and a future one further ahead, so it stays on its
 * side of now whatever weekday the seeding happens on.
 */
final class DemoSchedule {

  private static final int STEP_MINUTES = 30;
  private static final int SEARCH_DAYS = 14;

  private final ZoneId zone;
  private final LocalDate today;
  private final Map<String, List<Instant[]>> busy = new HashMap<>();

  DemoSchedule(ZoneId zone, Instant now) {
    this.zone = zone;
    this.today = LocalDate.ofInstant(now, zone);
  }

  /**
   * @param day the preferred day relative to today, never 0
   * @param preferred the preferred start time; the closest free one that day wins
   */
  Instant place(
      String pro, String customer, List<Range> hours, int day, LocalTime preferred, int minutes) {
    var taken = new ArrayList<Instant[]>();
    taken.addAll(busy.computeIfAbsent(pro, key -> new ArrayList<>()));
    taken.addAll(busy.computeIfAbsent(customer, key -> new ArrayList<>()));
    var direction = Integer.signum(day);
    for (int shift = 0; shift < SEARCH_DAYS; shift++) {
      var date = today.plusDays(day + (long) direction * shift);
      var start =
          starts(hours, date, minutes).stream()
              .sorted(
                  Comparator.comparing((LocalTime time) -> Duration.between(preferred, time).abs()))
              .map(time -> date.atTime(time).atZone(zone).toInstant())
              .filter(from -> free(taken, from, from.plusSeconds(minutes * 60L)))
              .findFirst();
      if (start.isPresent()) {
        var slot = new Instant[] {start.get(), start.get().plusSeconds(minutes * 60L)};
        busy.get(pro).add(slot);
        busy.get(customer).add(slot);
        return start.get();
      }
    }
    throw new IllegalStateException("No free demo slot for " + pro + " around day " + day);
  }

  private static List<LocalTime> starts(List<Range> hours, LocalDate date, int minutes) {
    var starts = new ArrayList<LocalTime>();
    for (var range : hours) {
      if (range.dayOfWeek() != date.getDayOfWeek().getValue()) {
        continue;
      }
      var room = Duration.between(range.start(), range.end()).toMinutes() - minutes;
      for (long offset = 0; offset <= room; offset += STEP_MINUTES) {
        starts.add(range.start().plusMinutes(offset));
      }
    }
    return starts;
  }

  private static boolean free(List<Instant[]> taken, Instant from, Instant to) {
    return taken.stream().noneMatch(slot -> slot[0].isBefore(to) && slot[1].isAfter(from));
  }
}
