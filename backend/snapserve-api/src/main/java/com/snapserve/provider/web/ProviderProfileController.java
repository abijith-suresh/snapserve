package com.snapserve.provider.web;

import com.snapserve.provider.ProviderApprovalService;
import com.snapserve.provider.ProviderSetupService;
import com.snapserve.shared.web.ApiProblem;
import com.snapserve.shared.web.OpenApiConfig;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping(path = "/api/v1/providers/me/profile", produces = MediaType.APPLICATION_JSON_VALUE)
@Tag(name = "Pro set-up", description = "The signed-in pro's profile and services")
class ProviderProfileController {

  private final ProviderSetupService setup;
  private final ProviderApprovalService approvals;
  private final CurrentProvider currentProvider;

  ProviderProfileController(
      ProviderSetupService setup,
      ProviderApprovalService approvals,
      CurrentProvider currentProvider) {
    this.setup = setup;
    this.approvals = approvals;
    this.currentProvider = currentProvider;
  }

  @GetMapping
  @Operation(
      operationId = "getMyProviderProfile",
      summary = "The signed-in pro's profile and onboarding status",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "200", description = "The profile")
  @ProOnlyResponses
  ProviderProfileResponse profile(@AuthenticationPrincipal Jwt jwt) {
    return ProviderProfileResponse.from(setup.profile(currentProvider.id(jwt)));
  }

  @PutMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
  @Operation(
      operationId = "updateMyProviderProfile",
      summary = "Replace the signed-in pro's profile, name and phone included",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "200", description = "The updated profile")
  @ApiResponse(
      responseCode = "400",
      description = "Invalid input, or a city that isn't listed; see fieldErrors",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @ProOnlyResponses
  ProviderProfileResponse update(
      @AuthenticationPrincipal Jwt jwt, @Valid @RequestBody ProviderProfileRequest body) {
    return ProviderProfileResponse.from(setup.update(currentProvider.id(jwt), body.toUpdate()));
  }

  @PostMapping("/review")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @Operation(
      operationId = "resubmitForReview",
      summary = "Send a sent-back profile for review again",
      description = "Repeating it while the profile is under review changes nothing.",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "204", description = "The profile is under review")
  @ApiResponse(
      responseCode = "409",
      description = "Already approved, not set up, suspended or no active service; see detail",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @ProOnlyResponses
  void resubmit(@AuthenticationPrincipal Jwt jwt) {
    approvals.resubmit(currentProvider.id(jwt));
  }
}
