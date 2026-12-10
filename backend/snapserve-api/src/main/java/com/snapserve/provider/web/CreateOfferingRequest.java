package com.snapserve.provider.web;

import com.snapserve.provider.OfferingService.OfferingChanges;
import com.snapserve.provider.PricingType;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import java.math.BigDecimal;
import java.util.UUID;

/** Rules are checked by the service, against the offering as it would be stored. */
@Schema(
    description =
        "A new service. FIXED needs durationMinutes; HOURLY needs minimumDurationMinutes. Durations"
            + " are 30-minute steps from 30 to 720. Amounts are INR, with two decimals.")
public record CreateOfferingRequest(
    @Schema(
            requiredMode = RequiredMode.REQUIRED,
            description = "An active category from GET /api/v1/categories")
        UUID categoryId,
    @Schema(
            requiredMode = RequiredMode.REQUIRED,
            description = "Unique among the pro's services, ignoring case",
            example = "Fix a leaking tap",
            maxLength = 120)
        String title,
    @Schema(maxLength = 2000) String description,
    @Schema(requiredMode = RequiredMode.REQUIRED) PricingType pricingType,
    @Schema(
            requiredMode = RequiredMode.REQUIRED,
            description = "Fixed price, or hourly rate for HOURLY; above 0, at most 1000000",
            example = "499")
        BigDecimal price,
    @Schema(description = "FIXED only", example = "60", multipleOf = 30) Integer durationMinutes,
    @Schema(description = "HOURLY only", example = "120", multipleOf = 30)
        Integer minimumDurationMinutes) {

  OfferingChanges toChanges() {
    return new OfferingChanges(
        categoryId,
        title,
        description,
        pricingType,
        price,
        durationMinutes,
        minimumDurationMinutes,
        null);
  }
}
