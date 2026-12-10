package com.snapserve.provider.web;

import com.snapserve.provider.OfferingService;
import com.snapserve.shared.web.ApiProblem;
import com.snapserve.shared.web.OpenApiConfig;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

@RestController
@RequestMapping(
    path = "/api/v1/providers/me/offerings",
    produces = MediaType.APPLICATION_JSON_VALUE)
@Tag(name = "Pro set-up", description = "The signed-in pro's profile and services")
class OfferingController {

  private final OfferingService offerings;
  private final CurrentProvider currentProvider;

  OfferingController(OfferingService offerings, CurrentProvider currentProvider) {
    this.offerings = offerings;
    this.currentProvider = currentProvider;
  }

  @GetMapping
  @Operation(
      operationId = "listMyOfferings",
      summary = "The signed-in pro's services, active ones first",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "200", description = "The services")
  @ProOnlyResponses
  List<OfferingResponse> list(@AuthenticationPrincipal Jwt jwt) {
    return offerings.list(currentProvider.id(jwt)).stream().map(OfferingResponse::from).toList();
  }

  @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
  @Operation(
      operationId = "createMyOffering",
      summary = "Add a service",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "201", description = "The new service")
  @ApiResponse(
      responseCode = "400",
      description = "Invalid input; see fieldErrors",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @ApiResponse(
      responseCode = "409",
      description = "The pro already has a service with this title; fieldErrors.title is set",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @ProOnlyResponses
  ResponseEntity<OfferingResponse> create(
      @AuthenticationPrincipal Jwt jwt, @RequestBody CreateOfferingRequest body) {
    var created = offerings.create(currentProvider.id(jwt), body.toChanges());
    var location =
        ServletUriComponentsBuilder.fromCurrentRequestUri()
            .path("/{id}")
            .buildAndExpand(created.id())
            .toUri();
    return ResponseEntity.status(HttpStatus.CREATED)
        .location(location)
        .body(OfferingResponse.from(created));
  }

  @PatchMapping(path = "/{offeringId}", consumes = MediaType.APPLICATION_JSON_VALUE)
  @Operation(
      operationId = "updateMyOffering",
      summary = "Edit, pause or resume one of the signed-in pro's services",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "200", description = "The updated service")
  @ApiResponse(
      responseCode = "400",
      description = "Invalid input; see fieldErrors",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @ApiResponse(
      responseCode = "404",
      description = "No such service",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @ApiResponse(
      responseCode = "409",
      description = "The pro already has another service with this title",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @ProOnlyResponses
  OfferingResponse update(
      @AuthenticationPrincipal Jwt jwt,
      @PathVariable UUID offeringId,
      @RequestBody UpdateOfferingRequest body) {
    return OfferingResponse.from(
        offerings.update(currentProvider.id(jwt), offeringId, body.toChanges()));
  }
}
