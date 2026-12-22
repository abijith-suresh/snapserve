package com.snapserve.admin.web;

import com.snapserve.catalog.web.CityResponse;
import com.snapserve.media.MediaService;
import com.snapserve.provider.PricingType;
import com.snapserve.provider.ProviderVerificationService;
import com.snapserve.provider.ProviderVerificationService.Candidate;
import com.snapserve.shared.Paging;
import com.snapserve.shared.web.OpenApiConfig;
import com.snapserve.shared.web.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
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

  private final ProviderVerificationService pros;

  AdminProController(ProviderVerificationService pros) {
    this.pros = pros;
  }

  @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
  @Operation(
      operationId = "listAdminPros",
      summary = "Pros waiting for the Verified badge, or pros who hold it",
      description = "Waiting: set up, unverified and not suspended, oldest first.",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "200", description = "One page of pros")
  @BadRequestResponse
  @AdminResponses
  PageResponse<AdminProResponse> list(
      @RequestParam(defaultValue = "false") boolean verified,
      @RequestParam(required = false) Integer page,
      @RequestParam(required = false) Integer size) {
    var paging = Paging.of(page, size, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
    return PageResponse.from(pros.pros(verified, paging), AdminProResponse::from);
  }

  @PutMapping("/{providerId}/verification")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @Operation(
      operationId = "verifyPro",
      summary = "Grant the Verified badge",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "204", description = "The pro holds the badge")
  @ProblemResponse
  @AdminResponses
  void verify(@PathVariable UUID providerId, @AuthenticationPrincipal Jwt jwt) {
    pros.verify(providerId, UUID.fromString(jwt.getSubject()));
  }

  @DeleteMapping("/{providerId}/verification")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @Operation(
      operationId = "revokeProVerification",
      summary = "Take the Verified badge away",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "204", description = "The pro doesn't hold the badge")
  @ProblemResponse
  @AdminResponses
  void revoke(@PathVariable UUID providerId) {
    pros.revoke(providerId);
  }

  @Schema(name = "AdminPro", description = "A pro, with what an admin judges them on")
  record AdminProResponse(
      @Schema(requiredMode = RequiredMode.REQUIRED) UUID id,
      @Schema(requiredMode = RequiredMode.REQUIRED) String displayName,
      String photoUrl,
      @Schema(requiredMode = RequiredMode.REQUIRED) String headline,
      @Schema(requiredMode = RequiredMode.REQUIRED) String bio,
      Integer yearsExperience,
      @Schema(requiredMode = RequiredMode.REQUIRED) Instant joinedAt,
      @Schema(description = "Unset while the pro doesn't hold the badge") Instant verifiedAt,
      @Schema(requiredMode = RequiredMode.REQUIRED) boolean suspended,
      @Schema(requiredMode = RequiredMode.REQUIRED, description = "Customers can see the page")
          boolean listed,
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
          pro.verifiedAt(),
          pro.suspended(),
          pro.listed(),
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
