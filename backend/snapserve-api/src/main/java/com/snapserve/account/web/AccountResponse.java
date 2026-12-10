package com.snapserve.account.web;

import com.snapserve.account.AccountRole;
import com.snapserve.account.AccountSummary;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import java.time.Instant;
import java.util.UUID;

@Schema(name = "Account", description = "The signed-in account")
public record AccountResponse(
    @Schema(requiredMode = RequiredMode.REQUIRED) UUID id,
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "asha@example.com") String email,
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "Asha Rao") String displayName,
    @Schema(requiredMode = RequiredMode.REQUIRED) AccountRole role,
    @Schema(requiredMode = RequiredMode.REQUIRED) Instant createdAt) {

  static AccountResponse from(AccountSummary account) {
    return new AccountResponse(
        account.id(), account.email(), account.displayName(), account.role(), account.createdAt());
  }
}
