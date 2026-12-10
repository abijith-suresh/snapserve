package com.snapserve.account.web;

import com.snapserve.shared.validation.MaxUtf8Bytes;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

@Schema(description = "The current password and the one to replace it with")
public record ChangePasswordRequest(
    @Schema(requiredMode = RequiredMode.REQUIRED, format = "password")
        @NotBlank(message = "Enter your current password")
        String currentPassword,
    @Schema(
            requiredMode = RequiredMode.REQUIRED,
            description = "At least 10 characters and at most 72 bytes",
            minLength = 10,
            format = "password")
        @NotBlank(message = "Choose a new password")
        @Size(min = 10, message = "Use at least 10 characters")
        @MaxUtf8Bytes(value = 72, message = "Use a shorter password (at most 72 bytes)")
        String newPassword) {}
