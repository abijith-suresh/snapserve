package com.snapserve.booking;

import com.snapserve.booking.SlotFinder.Busy;
import com.snapserve.provider.ProviderProfileService;
import com.snapserve.provider.WorkingHoursService;
import com.snapserve.provider.WorkingHoursService.Range;
import com.snapserve.shared.exception.ApiException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * A listed pro's free start times: their working hours, minus REQUESTED and CONFIRMED bookings,
 * under the rules in {@link SlotFinder}. Booking creation re-checks the chosen start with the same
 * rules, through {@link #check}, while holding the pro's lock.
 */
@Service
public class AvailabilityService {

  public static final int MAX_MINUTES = 12 * 60;
  static final String BAD_DURATION = "Use 30-minute steps, from 30 minutes to 12 hours";
  static final String NOT_FOUND = "There is no such pro";

  private final WorkingHoursService workingHours;
  private final ProviderProfileService providers;
  private final JdbcClient jdbc;
  private final Clock clock;

  AvailabilityService(
      WorkingHoursService workingHours,
      ProviderProfileService providers,
      JdbcClient jdbc,
      Clock clock) {
    this.workingHours = workingHours;
    this.providers = providers;
    this.clock = clock;
    this.jdbc = jdbc;
  }

  /**
   * @throws ApiException 404 when the pro isn't listed; 400 with a field error on {@code
   *     durationMinutes} when it isn't a 30-minute step between 30 minutes and 12 hours
   */
  @Transactional(readOnly = true)
  public Availability freeSlots(UUID providerId, int durationMinutes) {
    if (durationMinutes < SlotFinder.STEP_MINUTES
        || durationMinutes > MAX_MINUTES
        || durationMinutes % SlotFinder.STEP_MINUTES != 0) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST,
          "Request validation failed",
          Map.of("durationMinutes", BAD_DURATION));
    }
    if (!providers.isPubliclyVisible(providerId)) {
      throw new ApiException(HttpStatus.NOT_FOUND, NOT_FOUND);
    }
    var zone = workingHours.zone();
    var hours = workingHours.hours(providerId);
    if (hours.isEmpty()) {
      return new Availability(zone, durationMinutes, false, 0, List.of());
    }
    var now = clock.instant();
    var busy =
        busy(providerId, now, now.plus(SlotFinder.HORIZON).plusSeconds(durationMinutes * 60L));
    var byDay = new LinkedHashMap<LocalDate, List<Instant>>();
    for (var slot : SlotFinder.freeSlots(hours, busy, zone, now, durationMinutes)) {
      byDay.computeIfAbsent(LocalDate.ofInstant(slot, zone), d -> new ArrayList<>()).add(slot);
    }
    return new Availability(
        zone,
        durationMinutes,
        true,
        SlotFinder.longestStretchMinutes(hours),
        byDay.entrySet().stream().map(e -> new Day(e.getKey(), e.getValue())).toList());
  }

  /**
   * Whether a job of {@code durationMinutes} can start at {@code start}, by {@link
   * SlotFinder#isFree}: the same rules as {@link #freeSlots}, so the times offered are exactly the
   * times that can be booked. Call it while holding the pro's lock, with the working hours read
   * under that lock.
   */
  SlotCheck check(UUID providerId, List<Range> hours, Instant start, int durationMinutes) {
    var zone = workingHours.zone();
    var now = clock.instant();
    if (!SlotFinder.isFree(hours, List.of(), zone, now, start, durationMinutes)) {
      return SlotCheck.NOT_OFFERED;
    }
    var busy = busy(providerId, start, start.plusSeconds(durationMinutes * 60L));
    return SlotFinder.isFree(hours, busy, zone, now, start, durationMinutes)
        ? SlotCheck.FREE
        : SlotCheck.TAKEN;
  }

  /** The answer to {@link #check}. */
  enum SlotCheck {
    FREE,
    /** Outside working hours, too soon, past the horizon, or not on a slot boundary. */
    NOT_OFFERED,
    /** Overlaps a REQUESTED or CONFIRMED booking. */
    TAKEN
  }

  /**
   * The pro's REQUESTED and CONFIRMED bookings overlapping {@code [from, to)}. Package-level so
   * booking creation can re-check a slot with {@link SlotFinder#isFree} while holding a lock.
   */
  List<Busy> busy(UUID providerId, Instant from, Instant to) {
    return jdbc.sql(
            """
            SELECT scheduled_start, scheduled_end FROM bookings
            WHERE provider_id = :providerId AND status IN %s
              AND scheduled_start < :to AND scheduled_end > :from
            """
                .formatted(BookingStatus.HOLDS_TIME_SQL))
        .param("providerId", providerId)
        .param("from", from.atOffset(ZoneOffset.UTC))
        .param("to", to.atOffset(ZoneOffset.UTC))
        .query((rs, n) ->
            new Busy(
                rs.getObject("scheduled_start", OffsetDateTime.class).toInstant(),
                rs.getObject("scheduled_end", OffsetDateTime.class).toInstant()))
        .list();
  }

  /**
   * Free start times grouped by local date; only dates with at least one slot are listed. {@code
   * bookable} is false when the pro has no working hours at all. {@code longestStretchMinutes} lets
   * callers tell "booked up" from "no stretch of working hours is long enough".
   */
  public record Availability(
      ZoneId zone,
      int durationMinutes,
      boolean bookable,
      int longestStretchMinutes,
      List<Day> days) {}

  public record Day(LocalDate date, List<Instant> starts) {}
}
