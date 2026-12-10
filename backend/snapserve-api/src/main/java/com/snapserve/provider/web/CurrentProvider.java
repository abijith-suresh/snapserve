package com.snapserve.provider.web;

import com.snapserve.account.AccountService;
import com.snapserve.shared.exception.ApiException;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Component;

/**
 * The pro behind a request. The security config already requires the PROVIDER role on these routes;
 * this also refuses an access token that outlived its account's suspension.
 */
@Component
class CurrentProvider {

  private final AccountService accounts;

  CurrentProvider(AccountService accounts) {
    this.accounts = accounts;
  }

  UUID id(Jwt jwt) {
    UUID id;
    try {
      id = UUID.fromString(jwt.getSubject());
    } catch (IllegalArgumentException | NullPointerException e) {
      throw new ApiException(HttpStatus.UNAUTHORIZED, "Authentication is required");
    }
    var standing =
        accounts
            .find(id)
            .orElseThrow(
                () -> new ApiException(HttpStatus.UNAUTHORIZED, "Authentication is required"));
    if (standing.suspended()) {
      throw new ApiException(HttpStatus.FORBIDDEN, "This account is suspended");
    }
    return id;
  }
}
