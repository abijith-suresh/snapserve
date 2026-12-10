package com.snapserve.provider.web;

import com.snapserve.provider.WorkingHoursService.RangeInput;
import io.swagger.v3.oas.annotations.media.Schema;
import java.util.List;

@Schema(
    description =
        "The pro's whole week. Each range is on one weekday, in 30-minute steps, and ranges on the"
            + " same day must not overlap. Days with no range are days off. At most 6 ranges a day"
            + " and 42 in all. The latest end time is 23:30 (11:30 pm).")
public record WorkingHoursRequest(
    @Schema(requiredMode = Schema.RequiredMode.REQUIRED) List<Range> intervals) {

  @Schema(name = "WorkingHoursRangeRequest")
  public record Range(
      @Schema(
              description = "ISO weekday: 1 is Monday, 7 is Sunday",
              minimum = "1",
              maximum = "7",
              requiredMode = Schema.RequiredMode.REQUIRED)
          Integer dayOfWeek,
      @Schema(
              description = "Start, HH:mm in the deployment's time zone",
              example = "09:00",
              requiredMode = Schema.RequiredMode.REQUIRED)
          String start,
      @Schema(
              description = "End, HH:mm, after the start; the latest allowed is 23:30",
              example = "17:30",
              requiredMode = Schema.RequiredMode.REQUIRED)
          String end) {}

  List<RangeInput> toInput() {
    return intervals == null
        ? null
        : intervals.stream()
            .map(r -> r == null ? null : new RangeInput(r.dayOfWeek(), r.start(), r.end()))
            .toList();
  }
}
