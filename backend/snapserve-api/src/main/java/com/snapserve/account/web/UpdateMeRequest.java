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
            description =
                "Digits, spaces, brackets and dashes, with an optional leading +. Leave empty to"
                    + " remove it (pros must keep one).",
            example = "+91 98765 43210",
            maxLength = 32)
        @Size(max = 32, message = "Use at most 32 characters")
        @Pattern(
            regexp = "^$|^\\s*\\+?[0-9][0-9 ()-]{6,}[0-9]\\s*$",
            message = "Enter a valid phone number, like +91 98765 43210")
        String phone) {}
