package com.snapserve.provider.web;

import com.snapserve.provider.OfferingService.OfferingChanges;
import com.snapserve.provider.PricingType;
import io.swagger.v3.oas.annotations.media.Schema;
import java.math.BigDecimal;
import java.util.UUID;

/** Every field is optional; the result must satisfy the same rules as a new service. */
@Schema(
    description =
        "Changes to a service; omitted fields stay as they are. Switching pricingType drops the"
            + " old type's duration, so send the new one's. An empty description clears it. Set"
            + " active to false to pause the service and true to resume it.")
public record UpdateOfferingRequest(
    UUID categoryId,
    @Schema(maxLength = 120) String title,
    @Schema(maxLength = 2000) String description,
    PricingType pricingType,
    BigDecimal price,
    @Schema(multipleOf = 30) Integer durationMinutes,
    @Schema(multipleOf = 30) Integer minimumDurationMinutes,
    Boolean active) {

  OfferingChanges toChanges() {
    return new OfferingChanges(
        categoryId,
        title,
        description,
        pricingType,
        price,
        durationMinutes,
        minimumDurationMinutes,
        active);
  }
}
