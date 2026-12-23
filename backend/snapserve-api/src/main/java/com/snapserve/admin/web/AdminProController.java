package com.snapserve.admin.web;

import com.snapserve.catalog.web.CityResponse;
import com.snapserve.media.MediaService;
import com.snapserve.provider.PricingType;
import com.snapserve.provider.ProviderApprovalService;
import com.snapserve.provider.ProviderApprovalService.Candidate;
import com.snapserve.shared.Paging;
import com.snapserve.shared.web.OpenApiConfig;
import com.snapserve.shared.web.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/admin/pros")
@Tag(name = "Admin")
class AdminProController {

  static final int DEFAULT_PAGE_SIZE = 10;
  static final int MAX_PAGE_SIZE = 50;

  private final ProviderApprovalService pros;

  AdminProController(ProviderApprovalService pros) {
    this.pros = pros;
  }

  @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
  @Operation(
      operationId = "listAdminPros",
      summary = "Pros waiting to be approved",
      description = "Set up, not decided on and not suspended, those who joined first at the head.",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "200", description = "One page of pros")
  @BadRequestResponse
  @AdminResponses
  PageResponse<AdminProResponse> list(
      @RequestParam(required = false) Integer page, @RequestParam(required = false) Integer size) {
    var paging = Paging.of(page, size, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
    return PageResponse.from(pros.waiting(paging), AdminProResponse::from);
  }

  @PutMapping("/{providerId}/approval")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @Operation(
      operationId = "approvePro",
      summary = "Approve a pro, which lists them",
      description = "Approving an approved pro changes nothing.",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "204", description = "The pro is approved")
  @ProblemResponse
  @AdminResponses
  void approve(@PathVariable UUID providerId, @AuthenticationPrincipal Jwt jwt) {
    pros.approve(providerId, UUID.fromString(jwt.getSubject()));
  }

  @PostMapping(path = "/{providerId}/send-back", consumes = MediaType.APPLICATION_JSON_VALUE)
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @Operation(
      operationId = "sendBackPro",
      summary = "Send a pro under review back with a reason",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "204", description = "The pro was sent back")
  @ProblemResponse
  @AdminResponses
  void sendBack(
      @PathVariable UUID providerId,
      @Valid @RequestBody SendBackRequest body,
      @AuthenticationPrincipal Jwt jwt) {
    pros.sendBack(providerId, UUID.fromString(jwt.getSubject()), body.reason());
  }

  @Schema(name = "SendBackProRequest")
  record SendBackRequest(
      @Schema(
              requiredMode = RequiredMode.REQUIRED,
              description = "What the pro has to change; they read it",
              maxLength = ProviderApprovalService.MAX_REASON_LENGTH)
          @NotBlank(message = "Tell the pro what to change")
          @Size(
              max = ProviderApprovalService.MAX_REASON_LENGTH,
              message = "Use at most " + ProviderApprovalService.MAX_REASON_LENGTH + " characters")
          String reason) {}

  @Schema(name = "AdminPro", description = "A pro, with what an admin judges them on")
  record AdminProResponse(
      @Schema(requiredMode = RequiredMode.REQUIRED) UUID id,
      @Schema(requiredMode = RequiredMode.REQUIRED) String displayName,
      String photoUrl,
      @Schema(requiredMode = RequiredMode.REQUIRED) String headline,
      @Schema(requiredMode = RequiredMode.REQUIRED) String bio,
      Integer yearsExperience,
      @Schema(requiredMode = RequiredMode.REQUIRED) Instant joinedAt,
      @Schema(requiredMode = RequiredMode.REQUIRED) List<CityResponse> cities,
      @Schema(requiredMode = RequiredMode.REQUIRED, description = "Active services")
          List<AdminServiceResponse> services,
      @Schema(description = "Average of visible reviews; unset with none") BigDecimal rating,
      @Schema(requiredMode = RequiredMode.REQUIRED) long reviewCount) {

    static AdminProResponse from(Candidate pro) {
      return new AdminProResponse(
          pro.id(),
          pro.displayName(),
          MediaService.urlFor(pro.photoMediaId()),
          pro.headline(),
          pro.bio(),
          pro.yearsExperience(),
          pro.joinedAt(),
          pro.cities().stream().map(CityResponse::from).toList(),
          pro.services().stream()
              .map(service ->
                  new AdminServiceResponse(
                      service.title(),
                      service.categoryName(),
                      service.pricingType(),
                      service.price(),
                      service.durationMinutes(),
                      service.minimumDurationMinutes()))
              .toList(),
          pro.averageRating(),
          pro.reviewCount());
    }
  }

  @Schema(name = "AdminService")
  record AdminServiceResponse(
      @Schema(requiredMode = RequiredMode.REQUIRED) String title,
      @Schema(requiredMode = RequiredMode.REQUIRED) String categoryName,
      @Schema(requiredMode = RequiredMode.REQUIRED) PricingType pricingType,
      @Schema(
              requiredMode = RequiredMode.REQUIRED,
              description = "The fixed price, or the hourly rate")
          BigDecimal price,
      Integer durationMinutes,
      Integer minimumDurationMinutes) {}
}
