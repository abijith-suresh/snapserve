package com.snapserve.provider;

import com.snapserve.shared.SchedulingProperties;
import com.snapserve.shared.exception.ApiException;
import java.time.LocalTime;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * A pro's weekly working hours: for each weekday, zero or more non-overlapping ranges of wall-clock
 * time in the deployment's time zone. The week is always replaced as a whole, so what the pro sees
 * is exactly what is stored. A pro with no ranges can't be booked.
 *
 * <p>The slot calculation (#19) reads {@link #hours}: it turns each range on a date into UTC
 * instants with the zone from {@link #zone()}.
 */
@Service
public class WorkingHoursService {

  static final int MAX_RANGES_PER_DAY = 6;
  static final int MAX_RANGES = 7 * MAX_RANGES_PER_DAY;
  static final String TOO_MANY = "Use at most " + MAX_RANGES + " ranges in a week";
  static final String EMPTY_RANGE = "This range is empty; give it a day, a start and an end";
  static final String INTERVALS_REQUIRED = "Send the list of ranges; leave it empty for no hours";
  static final String BAD_DAY = "Choose a day of the week";
  static final String BAD_TIME = "Use a time like 09:00; the latest end time is 23:30";
  static final String STEPS = "Use 30-minute steps, like 09:00 or 09:30";
  static final String INVERTED = "End time must be after the start time";
  static final String OVERLAP = "This overlaps another range on the same day";
  static final String CONFLICT = "Your hours were changed at the same moment; try again";
  private static final Pattern TIME = Pattern.compile("\\d{2}:\\d{2}");

  private final ProviderProfileRepository profiles;
  private final WorkingHoursRepository hours;
  private final ProviderProfileService visibility;
  private final SchedulingProperties scheduling;

  WorkingHoursService(
      ProviderProfileRepository profiles,
      WorkingHoursRepository hours,
      ProviderProfileService visibility,
      SchedulingProperties scheduling) {
    this.profiles = profiles;
    this.hours = hours;
    this.visibility = visibility;
    this.scheduling = scheduling;
  }

  /** The zone every working-hours time is in. */
  public ZoneId zone() {
    return scheduling.zone();
  }

  /** The pro's ranges, ordered by day then start time. */
  @Transactional(readOnly = true)
  public List<Range> hours(UUID providerId) {
    return hours.findForProvider(providerId).stream().map(WorkingHoursService::range).toList();
  }

  /** Whether the pro has set any working hours at all. */
  @Transactional(readOnly = true)
  public boolean hasWorkingHours(UUID providerId) {
    return hours.existsByProviderId(providerId);
  }

  /**
   * Whether customers can book the pro: listed, and working at least some hours. Slot finding (#19)
   * and booking creation build on this.
   */
  @Transactional(readOnly = true)
  public boolean isBookable(UUID providerId) {
    return visibility.isPubliclyVisible(providerId) && hours.existsByProviderId(providerId);
  }

  @Transactional(readOnly = true)
  public WeekView week(UUID providerId) {
    return view(providerId, hours(providerId));
  }

  /**
   * Replaces the whole week.
   *
   * @throws ApiException 400 with a field error per bad range, keyed {@code intervals[<index>]};
   *     403 when the account has no pro profile
   */
  @Transactional
  public WeekView replace(UUID providerId, List<RangeInput> input) {
    // The row lock makes concurrent saves for one pro run one after the other, so two requests
    // can never each pass validation and then store ranges that overlap each other.
    if (profiles.findByIdForUpdate(providerId).isEmpty()) {
      throw new ApiException(HttpStatus.FORBIDDEN, "Only pros have working hours");
    }
    var ranges = validate(input);
    try {
      hours.deleteForProvider(providerId);
      hours.saveAllAndFlush(
          ranges.stream()
              .map(r -> new WorkingHours(providerId, r.dayOfWeek(), r.start(), r.end()))
              .toList());
    } catch (DataIntegrityViolationException e) {
      throw new ApiException(HttpStatus.CONFLICT, CONFLICT);
    }
    return view(providerId, ranges);
  }

  private WeekView view(UUID providerId, List<Range> ranges) {
    return new WeekView(
        zone(), ranges, !ranges.isEmpty() && visibility.isPubliclyVisible(providerId));
  }

  private static List<Range> validate(List<RangeInput> input) {
    if (input == null) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST,
          "Request validation failed",
          Map.of("intervals", INTERVALS_REQUIRED));
    }
    if (input.size() > MAX_RANGES) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "Request validation failed", Map.of("intervals", TOO_MANY));
    }
    Map<String, String> errors = new LinkedHashMap<>();
    var parsed = new ArrayList<Indexed>();
    for (int i = 0; i < input.size(); i++) {
      var error = parse(input.get(i), i, parsed);
      if (error != null) {
        errors.put("intervals[" + i + "]", error);
      }
    }
    var perDay = new LinkedHashMap<Integer, List<Indexed>>();
    parsed.forEach(
        p -> perDay.computeIfAbsent(p.range().dayOfWeek(), d -> new ArrayList<>()).add(p));
    for (var day : perDay.values()) {
      day.sort(Comparator.comparing(p -> p.range().start()));
      // Compare with the furthest end so far, not just the previous range: a range can sit
      // inside an earlier, longer one with another range between them.
      LocalTime furthestEnd = null;
      for (var later : day) {
        if (furthestEnd != null && later.range().start().isBefore(furthestEnd)) {
          errors.putIfAbsent("intervals[" + later.index() + "]", OVERLAP);
        }
        if (furthestEnd == null || later.range().end().isAfter(furthestEnd)) {
          furthestEnd = later.range().end();
        }
      }
      if (day.size() > MAX_RANGES_PER_DAY) {
        errors.putIfAbsent(
            "intervals[" + day.get(MAX_RANGES_PER_DAY).index() + "]",
            "Use at most " + MAX_RANGES_PER_DAY + " ranges a day");
      }
    }
    if (!errors.isEmpty()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Request validation failed", errors);
    }
    return parsed.stream()
        .map(Indexed::range)
        .sorted(Comparator.comparingInt(Range::dayOfWeek).thenComparing(Range::start))
        .toList();
  }

  /** Adds the parsed range to {@code out}; returns the error message, or null when it is fine. */
  private static String parse(RangeInput item, int index, List<Indexed> out) {
    if (item == null) {
      return EMPTY_RANGE;
    }
    if (item.dayOfWeek() == null || item.dayOfWeek() < 1 || item.dayOfWeek() > 7) {
      return BAD_DAY;
    }
    var start = time(item.start());
    var end = time(item.end());
    if (start == null || end == null) {
      return BAD_TIME;
    }
    if (!onStep(start) || !onStep(end)) {
      return STEPS;
    }
    if (!end.isAfter(start)) {
      return INVERTED;
    }
    out.add(new Indexed(index, new Range(item.dayOfWeek(), start, end)));
    return null;
  }

  private static boolean onStep(LocalTime time) {
    return time.getMinute() % 30 == 0 && time.getSecond() == 0 && time.getNano() == 0;
  }

  private static LocalTime time(String value) {
    if (value == null || !TIME.matcher(value).matches()) {
      return null;
    }
    try {
      return LocalTime.parse(value);
    } catch (DateTimeParseException e) {
      return null;
    }
  }

  private static Range range(WorkingHours row) {
    return new Range(row.dayOfWeek(), row.startTime(), row.endTime());
  }

  private record Indexed(int index, Range range) {}

  /** A range as sent: unparsed, so every mistake can be reported against the range it is in. */
  public record RangeInput(Integer dayOfWeek, String start, String end) {}

  /** A validated range: {@code dayOfWeek} is ISO (1 = Monday), times are in {@link #zone()}. */
  public record Range(int dayOfWeek, LocalTime start, LocalTime end) {}

  /** The pro's week, with whether customers can book them. */
  public record WeekView(ZoneId timeZone, List<Range> intervals, boolean bookable) {}
}
