package com.snapserve.account.web;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** The customer's saved service address, replaced as a whole; the rules a booking's address has. */
@Schema(description = "The customer's saved service address, replaced as a whole")
record SaveAddressRequest(
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "Flat 4B, Lake View Apartments")
        @NotBlank(message = "Enter the house or flat and street")
        @Size(max = 200, message = "Use at most 200 characters")
        String line1,
    @Schema(example = "Near the metro station", maxLength = 200)
        @Size(max = 200, message = "Use at most 200 characters")
        String line2,
    @Schema(
            requiredMode = RequiredMode.REQUIRED,
            description = "An active city, by slug",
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
        String postalCode) {}
