package com.snapserve.provider.web;

import com.snapserve.provider.WorkingHoursService;
import com.snapserve.shared.web.ApiProblem;
import com.snapserve.shared.web.OpenApiConfig;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping(
    path = "/api/v1/providers/me/working-hours",
    produces = MediaType.APPLICATION_JSON_VALUE)
@Tag(name = "Pro set-up", description = "The signed-in pro's profile and services")
class WorkingHoursController {

  private final WorkingHoursService workingHours;
  private final CurrentProvider currentProvider;

  WorkingHoursController(WorkingHoursService workingHours, CurrentProvider currentProvider) {
    this.workingHours = workingHours;
    this.currentProvider = currentProvider;
  }

  @GetMapping
  @Operation(
      operationId = "getMyWorkingHours",
      summary = "The signed-in pro's weekly working hours",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "200", description = "The week")
  @ProOnlyResponses
  WorkingHoursResponse get(@AuthenticationPrincipal Jwt jwt) {
    return WorkingHoursResponse.from(workingHours.week(currentProvider.id(jwt)));
  }

  @PutMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
  @Operation(
      operationId = "replaceMyWorkingHours",
      summary = "Replace the signed-in pro's whole week of working hours",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "200", description = "The saved week")
  @ApiResponse(
      responseCode = "400",
      description =
          "A range is inverted, ends after 23:30, is off the 30-minute steps or overlaps another;"
              + " fieldErrors is keyed intervals[<index>]",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @ApiResponse(
      responseCode = "409",
      description = "Another save changed the hours at the same moment",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @ProOnlyResponses
  WorkingHoursResponse replace(
      @AuthenticationPrincipal Jwt jwt, @RequestBody WorkingHoursRequest body) {
    return WorkingHoursResponse.from(workingHours.replace(currentProvider.id(jwt), body.toInput()));
  }
}
