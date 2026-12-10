package com.snapserve.account.web;

import com.snapserve.account.AuthProperties;
import com.snapserve.account.AuthService;
import jakarta.servlet.http.HttpServletRequest;
import java.time.Duration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Component;
import org.springframework.web.util.WebUtils;

/**
 * The refresh-token cookie: how it is set, cleared and read, for every endpoint that starts one.
 */
@Component
class RefreshCookies {

  static final String SET_COOKIE_DESCRIPTION =
      "The rotating refresh token: httpOnly, Secure, SameSite=Strict, Path=/api/v1/auth";

  private final AuthProperties properties;

  RefreshCookies(AuthProperties properties) {
    this.properties = properties;
  }

  ResponseEntity<AuthResponse> respond(
      ResponseEntity.BodyBuilder builder, AuthService.Session session) {
    return builder
        .header(
            HttpHeaders.SET_COOKIE,
            cookie(session.refreshToken(), session.refreshTokenTtl()).toString())
        .body(AuthResponse.from(session));
  }

  ResponseCookie cleared() {
    return cookie("", Duration.ZERO);
  }

  String read(HttpServletRequest request) {
    var cookie = WebUtils.getCookie(request, properties.refreshCookieName());
    return cookie == null ? null : cookie.getValue();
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
}
