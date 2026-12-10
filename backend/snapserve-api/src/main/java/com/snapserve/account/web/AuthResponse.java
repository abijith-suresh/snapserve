package com.snapserve.account.web;

import com.snapserve.account.AuthService;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;

@Schema(
    description =
        "A new access token. The rotating refresh token is set separately, as an httpOnly cookie.")
public record AuthResponse(
    @Schema(requiredMode = RequiredMode.REQUIRED, description = "Bearer token for API calls")
        String accessToken,
    @Schema(requiredMode = RequiredMode.REQUIRED, allowableValues = "Bearer") String tokenType,
    @Schema(
            requiredMode = RequiredMode.REQUIRED,
            description = "Seconds until the access token expires",
            example = "900")
        long expiresIn,
    @Schema(requiredMode = RequiredMode.REQUIRED) AccountResponse account) {

  static AuthResponse from(AuthService.Session session) {
    return new AuthResponse(
        session.accessToken(),
        "Bearer",
        session.accessTokenTtl().toSeconds(),
        AccountResponse.from(session.account()));
  }
}
