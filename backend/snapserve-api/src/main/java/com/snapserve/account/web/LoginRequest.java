package com.snapserve.account.web;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

@Schema(description = "Log in with email and password")
public record LoginRequest(
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "asha@example.com")
        @NotBlank(message = "Enter your email address")
        @Size(max = 320, message = "Use at most 320 characters")
        String email,
    @Schema(requiredMode = RequiredMode.REQUIRED, format = "password")
        @NotBlank(message = "Enter your password")
        @Size(max = 256, message = "Use at most 256 characters")
        String password) {

  /** Surrounding whitespace in an email is a typo, not part of the address. */
  public LoginRequest {
    email = email == null ? null : email.strip();
  }
}
