package com.snapserve.admin.web;

import com.snapserve.account.AccountRole;
import com.snapserve.admin.AdminOverviewService;
import com.snapserve.admin.AdminOverviewService.Overview;
import com.snapserve.booking.BookingStatus;
import com.snapserve.shared.web.OpenApiConfig;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Tag(name = "Admin", description = "The admin console; every operation needs the ADMIN role")
class AdminOverviewController {

  private final AdminOverviewService overview;

  AdminOverviewController(AdminOverviewService overview) {
    this.overview = overview;
  }

  @GetMapping(path = "/api/v1/admin/overview", produces = MediaType.APPLICATION_JSON_VALUE)
  @Operation(
      operationId = "getAdminOverview",
      summary = "How the marketplace is doing",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "200", description = "The numbers")
  @AdminResponses
  OverviewResponse overview() {
    return OverviewResponse.from(overview.overview());
  }

  @Schema(name = "AdminOverview")
  record OverviewResponse(
      @Schema(requiredMode = RequiredMode.REQUIRED, description = "Every role, in order")
          List<RoleCountResponse> accounts,
      @Schema(requiredMode = RequiredMode.REQUIRED, description = "Every status, in order")
          List<StatusCountResponse> bookings,
      @Schema(requiredMode = RequiredMode.REQUIRED, description = "Most booked first")
          List<TopCategoryResponse> topCategories,
      @Schema(requiredMode = RequiredMode.REQUIRED) long prosWaiting,
      @Schema(requiredMode = RequiredMode.REQUIRED) long hiddenReviews) {

    static OverviewResponse from(Overview overview) {
      return new OverviewResponse(
          overview.accounts().stream()
              .map(count -> new RoleCountResponse(count.role(), count.total(), count.suspended()))
              .toList(),
          overview.bookings().stream()
              .map(count -> new StatusCountResponse(count.status(), count.count()))
              .toList(),
          overview.topCategories().stream()
              .map(top -> new TopCategoryResponse(top.slug(), top.name(), top.bookings()))
              .toList(),
          overview.prosWaiting(),
          overview.hiddenReviews());
    }
  }

  @Schema(name = "AdminRoleCount")
  record RoleCountResponse(
      @Schema(requiredMode = RequiredMode.REQUIRED) AccountRole role,
      @Schema(requiredMode = RequiredMode.REQUIRED) long total,
      @Schema(requiredMode = RequiredMode.REQUIRED) long suspended) {}

  @Schema(name = "AdminStatusCount")
  record StatusCountResponse(
      @Schema(requiredMode = RequiredMode.REQUIRED) BookingStatus status,
      @Schema(requiredMode = RequiredMode.REQUIRED) long count) {}

  @Schema(name = "AdminTopCategory")
  record TopCategoryResponse(
      @Schema(requiredMode = RequiredMode.REQUIRED) String slug,
      @Schema(requiredMode = RequiredMode.REQUIRED) String name,
      @Schema(requiredMode = RequiredMode.REQUIRED) long bookings) {}
}
