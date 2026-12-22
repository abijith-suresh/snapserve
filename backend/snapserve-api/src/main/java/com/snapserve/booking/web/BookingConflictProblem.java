package com.snapserve.booking.web;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import java.math.BigDecimal;
import java.util.Map;

/**
 * Documentation-only shape of a 409 from POST /api/v1/bookings: the usual problem, plus the revised
 * quote when the pro changed the service. Rendered from {@code Quote.Revision}; never instantiated.
 */
@Schema(name = "BookingConflictProblem", description = "A problem+json 409 from a booking request")
record BookingConflictProblem(
    @Schema(example = "about:blank") String type,
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "Conflict") String title,
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "409") int status,
    @Schema(requiredMode = RequiredMode.REQUIRED) String detail,
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "/api/v1/bookings") String instance,
    @Schema(description = "Correlates the response with server logs") String requestId,
    @Schema(description = "Per-field messages, keyed by request field name")
        Map<String, String> fieldErrors,
    @Schema(
            description =
                "Set when the service's terms or price differ from what the request expected: the"
                    + " service as it is now, priced for the requested length where it still fits")
        RevisedQuote revisedQuote) {

  @Schema(name = "RevisedQuote")
  record RevisedQuote(
      @Schema(requiredMode = RequiredMode.REQUIRED, example = "Fix a leaking tap") String title,
      @Schema(
              requiredMode = RequiredMode.REQUIRED,
              allowableValues = {"FIXED", "HOURLY"})
          String pricingType,
      @Schema(
              requiredMode = RequiredMode.REQUIRED,
              description = "Fixed price, or hourly rate for HOURLY",
              example = "800")
          BigDecimal unitPrice,
      @Schema(requiredMode = RequiredMode.REQUIRED, example = "INR") String currency,
      @Schema(description = "The fixed length, for FIXED", example = "60", nullable = true)
          Integer durationMinutes,
      @Schema(description = "The shortest booking, for HOURLY", example = "120", nullable = true)
          Integer minimumDurationMinutes,
      @Schema(
              requiredMode = RequiredMode.REQUIRED,
              description = "The length the revised price is for",
              example = "60")
          int bookedMinutes,
      @Schema(
              requiredMode = RequiredMode.REQUIRED,
              description = "What the booking would cost now",
              example = "800")
          BigDecimal agreedPrice,
      @Schema(
              requiredMode = RequiredMode.REQUIRED,
              description = "True for hourly work, whose final bill depends on the time taken")
          boolean estimate) {}
}
