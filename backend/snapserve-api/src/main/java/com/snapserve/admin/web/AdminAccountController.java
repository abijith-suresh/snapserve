package com.snapserve.admin.web;

import com.snapserve.account.AccountAdminService;
import com.snapserve.account.AccountAdminService.AdminAccount;
import com.snapserve.account.AccountRole;
import com.snapserve.admin.AdminSuspensionService;
import com.snapserve.media.MediaService;
import com.snapserve.shared.Paging;
import com.snapserve.shared.web.OpenApiConfig;
import com.snapserve.shared.web.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.Instant;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/admin/accounts")
@Tag(name = "Admin")
class AdminAccountController {

  static final int DEFAULT_PAGE_SIZE = 20;
  static final int MAX_PAGE_SIZE = 50;

  /** Which accounts to list by standing. */
  enum AccountStatus {
    ACTIVE,
    SUSPENDED
  }

  private final AccountAdminService accounts;
  private final AdminSuspensionService suspensions;

  AdminAccountController(AccountAdminService accounts, AdminSuspensionService suspensions) {
    this.accounts = accounts;
    this.suspensions = suspensions;
  }

  @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
  @Operation(
      operationId = "listAdminAccounts",
      summary = "Accounts, newest first",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "200", description = "One page of accounts")
  @BadRequestResponse
  @AdminResponses
  PageResponse<AdminAccountResponse> list(
      @Parameter(description = "Part of a name or email") @RequestParam(required = false) String q,
      @RequestParam(required = false) AccountRole role,
      @RequestParam(required = false) AccountStatus status,
      @RequestParam(required = false) Integer page,
      @RequestParam(required = false) Integer size) {
    var paging = Paging.of(page, size, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
    var suspended = status == null ? null : status == AccountStatus.SUSPENDED;
    return PageResponse.from(
        accounts.search(q, role, suspended, paging), AdminAccountResponse::from);
  }

  @PutMapping("/{accountId}/suspension")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @Operation(
      operationId = "suspendAccount",
      summary = "Suspend a customer or pro and end their sessions",
      description =
          "Their bookings are left as they are. Access tokens already issued lapse within 15"
              + " minutes.",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "204", description = "The account is suspended")
  @ProblemResponse
  @AdminResponses
  void suspend(@PathVariable UUID accountId) {
    suspensions.suspend(accountId);
  }

  @DeleteMapping("/{accountId}/suspension")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @Operation(
      operationId = "reinstateAccount",
      summary = "Let a suspended account back in",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "204", description = "The account is active")
  @ProblemResponse
  @AdminResponses
  void reinstate(@PathVariable UUID accountId) {
    accounts.reinstate(accountId);
  }

  @Schema(name = "AdminAccount")
  record AdminAccountResponse(
      @Schema(requiredMode = RequiredMode.REQUIRED) UUID id,
      @Schema(requiredMode = RequiredMode.REQUIRED) String displayName,
      @Schema(requiredMode = RequiredMode.REQUIRED) String email,
      @Schema(requiredMode = RequiredMode.REQUIRED) AccountRole role,
      String photoUrl,
      @Schema(description = "Unset while the account is active") Instant suspendedAt,
      @Schema(requiredMode = RequiredMode.REQUIRED) Instant createdAt) {

    static AdminAccountResponse from(AdminAccount account) {
      return new AdminAccountResponse(
          account.id(),
          account.displayName(),
          account.email(),
          account.role(),
          MediaService.urlFor(account.photoMediaId()),
          account.suspendedAt(),
          account.createdAt());
    }
  }
}
