package com.snapserve.account.web;

import com.snapserve.account.PasswordResetService;
import com.snapserve.shared.web.ApiProblem;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.headers.Header;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping(path = "/api/v1/auth", produces = MediaType.APPLICATION_JSON_VALUE)
@Tag(name = "Auth")
class PasswordResetController {

  private final PasswordResetService passwordReset;

  PasswordResetController(PasswordResetService passwordReset) {
    this.passwordReset = passwordReset;
  }

  @PostMapping("/forgot-password")
  @ResponseStatus(HttpStatus.ACCEPTED)
  @Operation(
      operationId = "forgotPassword",
      summary = "Email a password reset link, if the address has an account",
      description =
          "Answers the same way whether or not there is an account. A new link replaces older"
              + " ones. Suspended accounts are sent nothing.")
  @ApiResponse(responseCode = "202", description = "Accepted")
  @ApiResponse(
      responseCode = "400",
      description = "Missing or malformed email; see fieldErrors",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @ApiResponse(
      responseCode = "429",
      description = "Too many requests for this address or IP, whether or not it has an account",
      headers =
          @Header(
              name = HttpHeaders.RETRY_AFTER,
              description = "Seconds until another request is allowed",
              schema = @Schema(type = "integer")),
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  void forgotPassword(@Valid @RequestBody ForgotPasswordRequest body, HttpServletRequest request) {
    passwordReset.requestReset(body.email(), request.getRemoteAddr());
  }

  @PostMapping("/reset-password")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @Operation(
      operationId = "resetPassword",
      summary = "Choose a new password with an emailed token",
      description =
          "Ends every session of the account: none can be refreshed, though access tokens already"
              + " issued work until they expire. It does not log in.")
  @ApiResponse(responseCode = "204", description = "Password changed")
  @ApiResponse(
      responseCode = "400",
      description = "Invalid input; see fieldErrors",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @ApiResponse(
      responseCode = "410",
      description = "The token is unknown, used, replaced or expired (one answer for all)",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  void resetPassword(@Valid @RequestBody ResetPasswordRequest body) {
    passwordReset.reset(body.token(), body.newPassword());
  }
}
