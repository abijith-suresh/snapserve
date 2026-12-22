package com.snapserve.account.web;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

@Schema(description = "Ask for a link to choose a new password")
public record ForgotPasswordRequest(
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "asha@example.com", maxLength = 320)
        @NotBlank(message = "Enter your email address")
        @Email(message = "Enter a valid email address")
        @Size(max = 320, message = "Use at most 320 characters")
        String email) {

  public ForgotPasswordRequest {
    email = email == null ? null : email.strip();
  }
}
