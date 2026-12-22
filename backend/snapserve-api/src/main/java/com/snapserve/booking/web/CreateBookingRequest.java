package com.snapserve.booking.web;

import com.snapserve.booking.BookingService.NewBooking;
import com.snapserve.booking.Quote;
import com.snapserve.provider.PricingType;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.UUID;

@Schema(
    description =
        "A booking request. The start must be one of the pro's free slots for this length (GET"
            + " /api/v1/providers/{providerId}/slots). The server prices the booking; the client"
            + " sends the terms and price it showed, and gets a 409 with a revisedQuote when the"
            + " pro changed the service since.")
public record CreateBookingRequest(
    @Schema(requiredMode = RequiredMode.REQUIRED) @NotNull(message = "Choose a pro")
        UUID providerId,
    @Schema(requiredMode = RequiredMode.REQUIRED, description = "One of the pro's active services")
        @NotNull(message = "Choose a service")
        UUID offeringId,
    @Schema(requiredMode = RequiredMode.REQUIRED, description = "A free slot's start, in UTC")
        @NotNull(message = "Choose a time")
        Instant start,
    @Schema(
            description =
                "How long to book. Required for HOURLY: at least the service's minimum, in"
                    + " 30-minute steps up to 720. Optional for FIXED, and must match its length.",
            example = "120",
            multipleOf = 30)
        Integer durationMinutes,
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "Flat 4B, Lake View Apartments")
        @NotBlank(message = "Enter the house or flat and street")
        @Size(max = 200, message = "Use at most 200 characters")
        String addressLine1,
    @Schema(example = "Near the metro station", maxLength = 200)
        @Size(max = 200, message = "Use at most 200 characters")
        String addressLine2,
    @Schema(
            requiredMode = RequiredMode.REQUIRED,
            description = "One of the cities the pro works in, by slug",
            example = "kochi")
        @NotBlank(message = "Choose a city")
        @Size(max = 80, message = "Use at most 80 characters")
        String citySlug,
    @Schema(
            requiredMode = RequiredMode.REQUIRED,
            description = "6-digit PIN code",
            example = "682001")
        @NotBlank(message = "Enter the PIN code")
        @Pattern(regexp = "^\\s*[1-9][0-9]{5}\\s*$", message = "Enter a 6-digit PIN code")
        String postalCode,
    @Schema(description = "Anything the pro should know", maxLength = 1000)
        @Size(max = 1000, message = "Use at most 1000 characters")
        String note,
    @Schema(description = "Also save this address on the profile for next time")
        Boolean saveAddress,
    @Schema(
            requiredMode = RequiredMode.REQUIRED,
            description = "The service's terms as the customer's page showed them")
        @NotNull(message = "Show the customer the service's terms first")
        @Valid
        ExpectedTerms expectedTerms,
    @Schema(
            requiredMode = RequiredMode.REQUIRED,
            description = "The price the customer's page showed for this booking",
            example = "499")
        @NotNull(message = "Show the customer the price first")
        BigDecimal expectedPrice) {

  /** A service's terms, with the same fields as the pro's public page. */
  @Schema(name = "ExpectedTerms")
  public record ExpectedTerms(
      @Schema(requiredMode = RequiredMode.REQUIRED, example = "Fix a leaking tap")
          @NotBlank(message = "Enter the service's title")
          String title,
      @Schema(requiredMode = RequiredMode.REQUIRED) @NotNull(message = "Choose a pricing type")
          PricingType pricingType,
      @Schema(requiredMode = RequiredMode.REQUIRED, example = "INR")
          @NotBlank(message = "Enter the currency")
          String currency,
      @Schema(
              requiredMode = RequiredMode.REQUIRED,
              description = "Fixed price, or hourly rate for HOURLY",
              example = "499")
          @NotNull(message = "Enter the price")
          BigDecimal price,
      @Schema(description = "Set for FIXED", example = "60") Integer durationMinutes,
      @Schema(description = "Set for HOURLY", example = "120") Integer minimumDurationMinutes) {}

  NewBooking toNewBooking() {
    return new NewBooking(
        providerId,
        offeringId,
        start,
        durationMinutes,
        new NewBooking.Place(addressLine1, addressLine2, citySlug, postalCode),
        new Quote.Seen(
            expectedTerms.title(),
            expectedTerms.pricingType(),
            expectedTerms.currency(),
            expectedTerms.price(),
            expectedTerms.durationMinutes(),
            expectedTerms.minimumDurationMinutes(),
            expectedPrice),
        note,
        Boolean.TRUE.equals(saveAddress));
  }
}
