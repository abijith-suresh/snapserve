package com.snapserve.account.web;

import com.snapserve.account.AuthProperties;
import com.snapserve.account.AuthService;
import com.snapserve.shared.web.ApiProblem;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.headers.Header;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import java.time.Duration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.util.WebUtils;

@RestController
@RequestMapping(path = "/api/v1/auth", produces = MediaType.APPLICATION_JSON_VALUE)
@Tag(name = "Auth", description = "Sign up, log in, refresh and log out")
class AuthController {

  private static final String SET_COOKIE_DESCRIPTION =
      "The rotating refresh token: httpOnly, Secure, SameSite=Strict, Path=/api/v1/auth";

  private final AuthService auth;
  private final AuthProperties properties;

  AuthController(AuthService auth, AuthProperties properties) {
    this.auth = auth;
    this.properties = properties;
  }

  @PostMapping("/register")
  @Operation(
      operationId = "register",
      summary = "Sign up as a customer or a pro, and start a session")
  @ApiResponse(
      responseCode = "201",
      description = "Account created and logged in",
      headers = @Header(name = HttpHeaders.SET_COOKIE, description = SET_COOKIE_DESCRIPTION))
  @ApiResponse(
      responseCode = "400",
      description = "Invalid input; see fieldErrors",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @ApiResponse(
      responseCode = "409",
      description = "Email already in use (ignoring case); fieldErrors.email is set",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  ResponseEntity<AuthResponse> register(
      @Valid @RequestBody RegisterRequest body, HttpServletRequest request) {
    var session =
        auth.register(
            body.displayName(),
            body.email(),
            body.password(),
            body.role().toAccountRole(),
            client(request));
    return withRefreshCookie(ResponseEntity.status(HttpStatus.CREATED), session);
  }

  @PostMapping("/login")
  @Operation(operationId = "login", summary = "Log in and start a session")
  @ApiResponse(
      responseCode = "200",
      description = "Logged in",
      headers = @Header(name = HttpHeaders.SET_COOKIE, description = SET_COOKIE_DESCRIPTION))
  @ApiResponse(
      responseCode = "400",
      description = "Missing email or password; see fieldErrors",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @ApiResponse(
      responseCode = "401",
      description = "Email or password is incorrect (one message for both)",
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
  @ApiResponse(
      responseCode = "429",
      description =
          "Too many failed attempts for this account or IP; refused even with the right password"
              + " until Retry-After passes",
      headers =
          @Header(
              name = HttpHeaders.RETRY_AFTER,
              description = "Seconds until another attempt is allowed",
              schema = @Schema(type = "integer")),
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  ResponseEntity<AuthResponse> login(
      @Valid @RequestBody LoginRequest body, HttpServletRequest request) {
    var session = auth.login(body.email(), body.password(), client(request));
    return withRefreshCookie(ResponseEntity.ok(), session);
  }

  @PostMapping("/refresh")
  @Operation(
      operationId = "refresh",
      summary = "Swap the refresh cookie for a new access token and a new refresh cookie",
      description =
          "Reads the refresh cookie. Each refresh token works once; presenting a used one again"
              + " ends the whole session.")
  @ApiResponse(
      responseCode = "200",
      description = "Session refreshed",
      headers = @Header(name = HttpHeaders.SET_COOKIE, description = SET_COOKIE_DESCRIPTION))
  @ApiResponse(
      responseCode = "401",
      description = "No usable refresh cookie: missing, expired, revoked or reused",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  ResponseEntity<AuthResponse> refresh(HttpServletRequest request, HttpServletResponse response) {
    try {
      var session = auth.refresh(refreshCookie(request));
      return withRefreshCookie(ResponseEntity.ok(), session);
    } catch (AuthService.SessionEndedException e) {
      // The cookie can never work again; clear it alongside the 401 problem.
      response.addHeader(HttpHeaders.SET_COOKIE, clearedCookie().toString());
      throw e;
    }
  }

  @PostMapping("/logout")
  @Operation(
      operationId = "logout",
      summary = "End this device's session and clear the refresh cookie",
      description = "Idempotent: succeeds without a cookie or with an already-ended session.")
  @ApiResponse(
      responseCode = "204",
      description = "Logged out",
      headers = @Header(name = HttpHeaders.SET_COOKIE, description = "Clears the refresh cookie"))
  ResponseEntity<Void> logout(HttpServletRequest request) {
    auth.logout(refreshCookie(request));
    return ResponseEntity.noContent()
        .header(HttpHeaders.SET_COOKIE, clearedCookie().toString())
        .build();
  }

  private ResponseEntity<AuthResponse> withRefreshCookie(
      ResponseEntity.BodyBuilder builder, AuthService.Session session) {
    return builder
        .header(
            HttpHeaders.SET_COOKIE,
            cookie(session.refreshToken(), session.refreshTokenTtl()).toString())
        .body(AuthResponse.from(session));
  }

  private ResponseCookie clearedCookie() {
    return cookie("", Duration.ZERO);
  }

  private ResponseCookie cookie(String value, Duration maxAge) {
    return ResponseCookie.from(properties.refreshCookieName(), value)
        .httpOnly(true)
        .secure(properties.refreshCookieSecure())
        .sameSite("Strict")
        .path(AuthProperties.REFRESH_COOKIE_PATH)
        .maxAge(maxAge)
        .build();
  }

  private String refreshCookie(HttpServletRequest request) {
    var cookie = WebUtils.getCookie(request, properties.refreshCookieName());
    return cookie == null ? null : cookie.getValue();
  }

  private static AuthService.ClientInfo client(HttpServletRequest request) {
    return new AuthService.ClientInfo(
        request.getHeader(HttpHeaders.USER_AGENT), request.getRemoteAddr());
  }
}
