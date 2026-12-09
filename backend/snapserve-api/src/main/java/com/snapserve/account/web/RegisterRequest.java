package com.snapserve.account.web;

import com.snapserve.account.AccountRole;
import com.snapserve.shared.validation.MaxUtf8Bytes;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

@Schema(description = "Sign up as a customer or a pro")
public record RegisterRequest(
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "Asha Rao", maxLength = 120)
        @NotBlank(message = "Enter your name")
        @Size(max = 120, message = "Use at most 120 characters")
        String displayName,
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "asha@example.com", maxLength = 320)
        @NotBlank(message = "Enter your email address")
        @Email(message = "Enter a valid email address")
        @Size(max = 320, message = "Use at most 320 characters")
        String email,
    @Schema(
            requiredMode = RequiredMode.REQUIRED,
            description = "At least 10 characters and at most 72 bytes",
            minLength = 10,
            format = "password")
        @NotBlank(message = "Choose a password")
        @Size(min = 10, message = "Use at least 10 characters")
        @MaxUtf8Bytes(value = 72, message = "Use a shorter password (at most 72 bytes)")
        String password,
    @Schema(
            requiredMode = RequiredMode.REQUIRED,
            description = "Admins cannot sign up; the first admin is created at startup")
        @NotNull(message = "Choose customer or pro")
        SignupRole role) {

  /** Surrounding whitespace in an email is a typo, not part of the address. */
  public RegisterRequest {
    email = email == null ? null : email.strip();
  }

  /** The roles sign-up may create. */
  public enum SignupRole {
    CUSTOMER,
    PROVIDER;

    AccountRole toAccountRole() {
      return AccountRole.valueOf(name());
    }
  }
}
