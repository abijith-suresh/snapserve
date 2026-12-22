package com.snapserve.booking;

import com.snapserve.provider.WorkingHoursService.Range;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;

/**
 * Finds the start times a pro is free for a job of a given length. Pure: everything it needs is
 * passed in, so the rules are unit-tested directly.
 *
 * <ul>
 *   <li>Slots start on 30-minute boundaries of the wall clock in the deployment's zone.
 *   <li>The earliest start is {@link #LEAD_TIME} from now; the latest is {@link #HORIZON} from now.
 *   <li>The whole job fits inside working hours on one day. Ranges that touch (09:00-12:00 and
 *       12:00-15:00) count as one stretch, so a job may run across the join.
 *   <li>It overlaps no busy interval (a REQUESTED or CONFIRMED booking). Touching is fine: a
 *       booking ending at 11:00 leaves 11:00 free.
 *   <li>Wall-clock times a daylight-saving change skips or repeats are never offered, nor is a job
 *       that would run across such a change.
 * </ul>
 */
public final class SlotFinder {

  public static final int STEP_MINUTES = 30;
  public static final Duration LEAD_TIME = Duration.ofHours(2);
  public static final Duration HORIZON = Duration.ofDays(30);

  private SlotFinder() {}

  /** A half-open interval {@code [start, end)} in which the pro is already booked. */
  public record Busy(Instant start, Instant end) {}

  /** Free start times, earliest first, for a job of {@code minutes}. */
  public static List<Instant> freeSlots(
      List<Range> hours, List<Busy> busy, ZoneId zone, Instant now, int minutes) {
    if (hours.isEmpty() || minutes <= 0) {
      return List.of();
    }
    var length = Duration.ofMinutes(minutes);
    var earliest = now.plus(LEAD_TIME);
    var latest = now.plus(HORIZON);
    var stretches = stretchesByDay(hours);
    var sortedBusy = busy.stream().sorted(Comparator.comparing(Busy::start)).toList();

    var slots = new ArrayList<Instant>();
    var lastDay = LocalDate.ofInstant(latest, zone);
    for (var day = LocalDate.ofInstant(earliest, zone);
        !day.isAfter(lastDay);
        day = day.plusDays(1)) {
      for (var stretch : stretches.get(day.getDayOfWeek().getValue() - 1)) {
        for (int at = stretch.start(); at + minutes <= stretch.end(); at += STEP_MINUTES) {
          var start = instant(day.atStartOfDay().plusMinutes(at), zone);
          var end = instant(day.atStartOfDay().plusMinutes(at + minutes), zone);
          if (start != null
              && end != null
              && Duration.between(start, end).equals(length)
              && !start.isBefore(earliest)
              && !start.isAfter(latest)
              && free(start, end, sortedBusy)) {
            slots.add(start);
          }
        }
      }
    }
    return slots;
  }

  /**
   * Whether one start time is free for a job of {@code minutes}, under exactly the rules of {@link
   * #freeSlots}: the check booking creation repeats while holding the pro's lock.
   */
  public static boolean isFree(
      List<Range> hours, List<Busy> busy, ZoneId zone, Instant now, Instant start, int minutes) {
    if (hours.isEmpty() || minutes <= 0) {
      return false;
    }
    if (start.isBefore(now.plus(LEAD_TIME)) || start.isAfter(now.plus(HORIZON))) {
      return false;
    }
    var local = LocalDateTime.ofInstant(start, zone);
    int at = local.getHour() * 60 + local.getMinute();
    if (local.getSecond() != 0 || local.getNano() != 0 || at % STEP_MINUTES != 0) {
      return false;
    }
    var day = local.toLocalDate();
    var end = instant(day.atStartOfDay().plusMinutes(at + minutes), zone);
    if (!start.equals(instant(local, zone))
        || end == null
        || !Duration.between(start, end).equals(Duration.ofMinutes(minutes))) {
      return false;
    }
    var fits =
        stretchesByDay(hours).get(day.getDayOfWeek().getValue() - 1).stream()
            .anyMatch(stretch -> stretch.start() <= at && at + minutes <= stretch.end());
    return fits
        && free(start, end, busy.stream().sorted(Comparator.comparing(Busy::start)).toList());
  }

  /**
   * The longest unbroken run of working time on any weekday, in minutes, with touching ranges
   * joined. A job longer than this never fits, however empty the diary.
   */
  public static int longestStretchMinutes(List<Range> hours) {
    return stretchesByDay(hours).stream()
        .flatMap(List::stream)
        .mapToInt(stretch -> stretch.end() - stretch.start())
        .max()
        .orElse(0);
  }

  /** The instant for a wall-clock time, or null when the zone skips or repeats it. */
  private static Instant instant(LocalDateTime time, ZoneId zone) {
    var offsets = zone.getRules().getValidOffsets(time);
    return offsets.size() == 1 ? time.toInstant(offsets.getFirst()) : null;
  }

  private static boolean free(Instant start, Instant end, List<Busy> sortedBusy) {
    for (var busy : sortedBusy) {
      if (!busy.start().isBefore(end)) {
        return true; // sorted by start: nothing later can overlap
      }
      if (busy.end().isAfter(start)) {
        return false;
      }
    }
    return true;
  }

  /** Minutes from midnight, {@code [start, end)}. */
  private record Stretch(int start, int end) {}

  /** Each weekday's ranges, merged where they touch or overlap. Index 0 is Monday. */
  private static List<List<Stretch>> stretchesByDay(List<Range> hours) {
    var days = new ArrayList<List<Stretch>>();
    for (int day = 1; day <= 7; day++) {
      final int dayOfWeek = day;
      var merged = new ArrayList<Stretch>();
      hours.stream()
          .filter(range -> range.dayOfWeek() == dayOfWeek)
          .map(range -> new Stretch(minutes(range.start()), minutes(range.end())))
          .sorted(Comparator.comparingInt(Stretch::start))
          .forEach(next -> {
            var last = merged.isEmpty() ? null : merged.getLast();
            if (last != null && next.start() <= last.end()) {
              merged.set(
                  merged.size() - 1, new Stretch(last.start(), Math.max(last.end(), next.end())));
            } else {
              merged.add(next);
            }
          });
      days.add(merged);
    }
    return days;
  }

  private static int minutes(java.time.LocalTime time) {
    return time.getHour() * 60 + time.getMinute();
  }
}
