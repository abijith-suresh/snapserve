package com.snapserve.provider.web;

import com.snapserve.catalog.web.CategoryResponse;
import com.snapserve.provider.OfferingService.OfferingView;
import com.snapserve.provider.PricingType;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Schema(name = "Offering", description = "One of the signed-in pro's services")
public record OfferingResponse(
    @Schema(requiredMode = RequiredMode.REQUIRED) UUID id,
    @Schema(requiredMode = RequiredMode.REQUIRED) CategoryResponse category,
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "Fix a leaking tap") String title,
    String description,
    @Schema(requiredMode = RequiredMode.REQUIRED) PricingType pricingType,
    @Schema(
            requiredMode = RequiredMode.REQUIRED,
            description = "Fixed price, or hourly rate for HOURLY",
            example = "499")
        BigDecimal price,
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "INR") String currency,
    @Schema(description = "Set for FIXED", example = "60") Integer durationMinutes,
    @Schema(description = "Set for HOURLY", example = "120") Integer minimumDurationMinutes,
    @Schema(requiredMode = RequiredMode.REQUIRED, description = "False while paused")
        boolean active,
    @Schema(requiredMode = RequiredMode.REQUIRED) Instant createdAt,
    @Schema(requiredMode = RequiredMode.REQUIRED) Instant updatedAt) {

  static OfferingResponse from(OfferingView view) {
    return new OfferingResponse(
        view.id(),
        CategoryResponse.from(view.category()),
        view.title(),
        view.description(),
        view.pricingType(),
        view.price(),
        view.currency(),
        view.durationMinutes(),
        view.minimumDurationMinutes(),
        view.active(),
        view.createdAt(),
        view.updatedAt());
  }
}
