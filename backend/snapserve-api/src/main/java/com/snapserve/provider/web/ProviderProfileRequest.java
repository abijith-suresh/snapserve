package com.snapserve.provider.web;

import com.snapserve.provider.ProviderSetupService.ProfileUpdate;
import io.swagger.v3.oas.annotations.media.ArraySchema;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.UUID;

@Schema(description = "A pro's profile, replaced as a whole")
public record ProviderProfileRequest(
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "Ravi Kumar", maxLength = 120)
        @NotBlank(message = "Enter your name")
        @Size(max = 120, message = "Use at most 120 characters")
        String displayName,
    @Schema(
            requiredMode = RequiredMode.REQUIRED,
            example = "Licensed plumber for leaks, fittings and bathroom repairs",
            maxLength = 160)
        @NotBlank(message = "Add a headline")
        @Size(max = 160, message = "Use at most 160 characters")
        String headline,
    @Schema(requiredMode = RequiredMode.REQUIRED, maxLength = 2000)
        @NotBlank(message = "Tell customers about your work")
        @Size(max = 2000, message = "Use at most 2000 characters")
        String bio,
    @Schema(
            requiredMode = RequiredMode.REQUIRED,
            description =
                "7 to 15 digits, with spaces, brackets and dashes and an optional leading +",
            example = "+91 98765 43210",
            maxLength = 32)
        @NotBlank(message = "Enter a phone number")
        @Size(max = 32, message = "Use at most 32 characters")
        @Pattern(
            regexp = "^(?=(?:\\D*\\d){7,15}\\D*$)\\+?[0-9][0-9 ()-]*[0-9]$",
            message = "Enter a valid phone number, like +91 98765 43210")
        String phone,
    @Schema(minimum = "0", maximum = "80", example = "8")
        @Min(value = 0, message = "Enter a number from 0 to 80")
        @Max(value = 80, message = "Enter a number from 0 to 80")
        Integer yearsExperience,
    @ArraySchema(
            arraySchema =
                @Schema(
                    requiredMode = RequiredMode.REQUIRED,
                    description = "Active cities from GET /api/v1/cities; at least one"),
            maxItems = 50)
        @NotEmpty(message = "Choose at least one city")
        @Size(max = 50, message = "Choose at most 50 cities")
        List<@NotNull(message = "Choose from the listed cities") UUID> cityIds) {

  ProfileUpdate toUpdate() {
    return new ProfileUpdate(
        displayName, headline, bio, phone, yearsExperience, new LinkedHashSet<>(cityIds));
  }
}
