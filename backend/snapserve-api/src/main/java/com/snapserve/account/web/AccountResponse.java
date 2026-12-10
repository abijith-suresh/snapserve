package com.snapserve.account.web;

import com.snapserve.account.AccountRole;
import com.snapserve.account.AccountSummary;
import com.snapserve.media.MediaService;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import java.time.Instant;
import java.util.UUID;

@Schema(name = "Account", description = "The signed-in account")
public record AccountResponse(
    @Schema(requiredMode = RequiredMode.REQUIRED) UUID id,
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "asha@example.com") String email,
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "Asha Rao") String displayName,
    @Schema(description = "Unset until the person adds one", example = "+91 98765 43210")
        String phone,
    @Schema(
            description = "Where the profile photo loads from; unset means show initials",
            example = "/api/v1/media/0d5c6a52-6a0e-4f0b-9d62-6a1f4a1b2c3d")
        String photoUrl,
    @Schema(requiredMode = RequiredMode.REQUIRED) AccountRole role,
    @Schema(requiredMode = RequiredMode.REQUIRED) Instant createdAt) {

  static AccountResponse from(AccountSummary account) {
    return new AccountResponse(
        account.id(),
        account.email(),
        account.displayName(),
        account.phone(),
        MediaService.urlFor(account.photoMediaId()),
        account.role(),
        account.createdAt());
  }
}
