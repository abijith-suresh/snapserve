package com.snapserve.account.web;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

@Schema(description = "The name and phone on the signed-in account, replaced as a whole")
public record UpdateMeRequest(
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "Asha Rao", maxLength = 120)
        @NotBlank(message = "Enter your name")
        @Size(max = 120, message = "Use at most 120 characters")
        String displayName,
    @Schema(
            requiredMode = RequiredMode.REQUIRED,
            nullable = true,
            description =
                "7 to 15 digits, with spaces, brackets and dashes and an optional leading +."
                    + " Always sent; null or empty removes it (pros must keep one).",
            example = "+91 98765 43210",
            maxLength = 32)
        @Size(max = 32, message = "Use at most 32 characters")
        @Pattern(
            regexp = "^$|^\\s*(?=(?:\\D*\\d){7,15}\\D*$)\\+?[0-9][0-9 ()-]*[0-9]\\s*$",
            message = "Enter a valid phone number, like +91 98765 43210")
        String phone) {}
