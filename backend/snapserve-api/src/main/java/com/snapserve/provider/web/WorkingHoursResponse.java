package com.snapserve.provider.web;

import com.snapserve.provider.WorkingHoursService.WeekView;
import io.swagger.v3.oas.annotations.media.Schema;
import java.time.format.DateTimeFormatter;
import java.util.List;

@Schema(name = "WorkingHours")
public record WorkingHoursResponse(
    @Schema(
            requiredMode = Schema.RequiredMode.REQUIRED,
            description = "IANA zone the times are in; the same for every pro",
            example = "Asia/Kolkata")
        String timeZone,
    @Schema(
            requiredMode = Schema.RequiredMode.REQUIRED,
            description = "Ranges ordered by day, then start")
        List<Range> intervals,
    @Schema(
            requiredMode = Schema.RequiredMode.REQUIRED,
            description =
                "Whether customers can book this pro: listed and working at least one range."
                    + " A pro with no hours is unavailable.")
        boolean bookable) {

  private static final DateTimeFormatter HH_MM = DateTimeFormatter.ofPattern("HH:mm");

  @Schema(name = "WorkingHoursRange")
  public record Range(
      @Schema(
              requiredMode = Schema.RequiredMode.REQUIRED,
              description = "ISO weekday: 1 is Monday, 7 is Sunday")
          int dayOfWeek,
      @Schema(requiredMode = Schema.RequiredMode.REQUIRED, example = "09:00") String start,
      @Schema(requiredMode = Schema.RequiredMode.REQUIRED, example = "17:30") String end) {}

  static WorkingHoursResponse from(WeekView week) {
    return new WorkingHoursResponse(
        week.timeZone().getId(),
        week.intervals().stream()
            .map(r -> new Range(r.dayOfWeek(), r.start().format(HH_MM), r.end().format(HH_MM)))
            .toList(),
        week.bookable());
  }
}
