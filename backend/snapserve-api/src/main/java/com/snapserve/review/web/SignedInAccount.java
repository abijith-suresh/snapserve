package com.snapserve.review.web;

import com.snapserve.account.AccountService;
import com.snapserve.shared.exception.ApiException;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Component;

/** The account behind a request, refusing a token that outlived its account or its standing. */
@Component
class SignedInAccount {

  private final AccountService accounts;

  SignedInAccount(AccountService accounts) {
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
