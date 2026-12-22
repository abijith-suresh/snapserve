package com.snapserve.booking.web;

import com.snapserve.booking.AvailabilityService;
import com.snapserve.booking.AvailabilityService.Availability;
import com.snapserve.shared.web.ApiProblem;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Tag(name = "Discovery")
class ProviderSlotsController {

  private final AvailabilityService availability;

  ProviderSlotsController(AvailabilityService availability) {
    this.availability = availability;
  }

  @GetMapping(
      path = "/api/v1/providers/{providerId}/slots",
      produces = MediaType.APPLICATION_JSON_VALUE)
  @Operation(
      operationId = "listProviderSlots",
      summary = "A listed pro's free start times over the next 30 days",
      description =
          "Starts are on 30-minute boundaries, at least 2 hours from now. The whole job fits in"
              + " the pro's working hours and overlaps no requested or confirmed booking.")
  @ApiResponse(responseCode = "200", description = "Free start times, by day")
  @ApiResponse(
      responseCode = "400",
      description = "A duration that isn't a 30-minute step up to 12 hours; see fieldErrors",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @ApiResponse(
      responseCode = "404",
      description = "No such pro, or the pro isn't listed",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  SlotsResponse slots(
      @PathVariable UUID providerId,
      @Parameter(description = "How long the job takes, in minutes", example = "60") @RequestParam
          int durationMinutes) {
    return SlotsResponse.from(availability.freeSlots(providerId, durationMinutes));
  }

  @Schema(name = "ProviderSlots")
  record SlotsResponse(
      @Schema(
              requiredMode = RequiredMode.REQUIRED,
              description = "IANA zone the dates are in",
              example = "Asia/Kolkata")
          String timeZone,
      @Schema(requiredMode = RequiredMode.REQUIRED, example = "60") int durationMinutes,
      @Schema(
              requiredMode = RequiredMode.REQUIRED,
              description = "False when the pro has set no working hours")
          boolean bookable,
      @Schema(
              requiredMode = RequiredMode.REQUIRED,
              description =
                  "The longest unbroken run of working hours on any day, in minutes; a longer job"
                      + " never fits",
              example = "480")
          int longestStretchMinutes,
      @Schema(
              requiredMode = RequiredMode.REQUIRED,
              description = "Days with at least one free start, in order")
          List<SlotDay> days) {

    static SlotsResponse from(Availability availability) {
      return new SlotsResponse(
          availability.zone().getId(),
          availability.durationMinutes(),
          availability.bookable(),
          availability.longestStretchMinutes(),
          availability.days().stream().map(d -> new SlotDay(d.date(), d.starts())).toList());
    }
  }

  @Schema(name = "SlotDay")
  record SlotDay(
      @Schema(requiredMode = RequiredMode.REQUIRED, description = "Local date in timeZone")
          LocalDate date,
      @Schema(requiredMode = RequiredMode.REQUIRED, description = "Start times, in UTC")
          List<Instant> starts) {}
}
