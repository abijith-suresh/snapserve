package com.snapserve.account.web;

import com.snapserve.account.AccountService;
import com.snapserve.shared.exception.ApiException;
import com.snapserve.shared.web.ApiProblem;
import com.snapserve.shared.web.OpenApiConfig;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.Optional;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping(path = "/api/v1/me", produces = MediaType.APPLICATION_JSON_VALUE)
@Tag(name = "Account", description = "The signed-in account")
class MeController {

  private final AccountService accounts;

  MeController(AccountService accounts) {
    this.accounts = accounts;
  }

  @GetMapping
  @Operation(
      operationId = "getMe",
      summary = "The signed-in account",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "200", description = "The account")
  @ApiResponse(
      responseCode = "401",
      description = "Missing, invalid or expired access token",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @ApiResponse(
      responseCode = "403",
      description = "The account is suspended",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  AccountResponse me(@AuthenticationPrincipal Jwt jwt) {
    var standing = accountId(jwt).flatMap(accounts::find).orElseThrow(MeController::unauthorized);
    if (standing.suspended()) {
      throw new ApiException(HttpStatus.FORBIDDEN, "This account is suspended");
    }
    return AccountResponse.from(standing.account());
  }

  /** A validly signed token whose subject is not an account id is still not a session. */
  private static Optional<UUID> accountId(Jwt jwt) {
    try {
      return Optional.of(UUID.fromString(jwt.getSubject()));
    } catch (IllegalArgumentException | NullPointerException e) {
      return Optional.empty();
    }
  }

  private static ApiException unauthorized() {
    return new ApiException(HttpStatus.UNAUTHORIZED, "Authentication is required");
  }
}
