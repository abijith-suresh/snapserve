package com.snapserve.account.web;

import com.snapserve.account.AccountService;
import com.snapserve.account.AuthService;
import com.snapserve.account.CustomerAddress;
import com.snapserve.catalog.CatalogService;
import com.snapserve.media.MediaService;
import com.snapserve.shared.exception.ApiException;
import com.snapserve.shared.web.ApiProblem;
import com.snapserve.shared.web.OpenApiConfig;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.headers.Header;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

@RestController
@RequestMapping(path = "/api/v1/me", produces = MediaType.APPLICATION_JSON_VALUE)
@Tag(name = "Account", description = "The signed-in account")
class MeController {

  private static final String SECURITY = OpenApiConfig.BEARER;

  private final AccountService accounts;
  private final AuthService auth;
  private final RefreshCookies cookies;
  private final CatalogService catalog;

  MeController(
      AccountService accounts, AuthService auth, RefreshCookies cookies, CatalogService catalog) {
    this.accounts = accounts;
    this.auth = auth;
    this.cookies = cookies;
    this.catalog = catalog;
  }

  @GetMapping
  @Operation(
      operationId = "getMe",
      summary = "The signed-in account",
      security = @SecurityRequirement(name = SECURITY))
  @ApiResponse(responseCode = "200", description = "The account")
  @AccountProblems
  AccountResponse me(@AuthenticationPrincipal Jwt jwt) {
    return current(accountId(jwt));
  }

  @PutMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
  @Operation(
      operationId = "updateMe",
      summary = "Replace the signed-in account's name and phone",
      security = @SecurityRequirement(name = SECURITY))
  @ApiResponse(responseCode = "200", description = "The updated account")
  @ApiResponse(
      responseCode = "400",
      description = "Invalid input; see fieldErrors",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @AccountProblems
  AccountResponse update(
      @AuthenticationPrincipal Jwt jwt, @Valid @RequestBody UpdateMeRequest body) {
    var id = accountId(jwt);
    current(id);
    if (!body.isPhoneSent()) {
      var message = "Send the phone, or null to remove it";
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "Request validation failed", Map.of("phone", message));
    }
    accounts.updateOwnContact(id, body.getDisplayName(), body.getPhone());
    return current(id);
  }

  @PutMapping(path = "/photo", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  @Operation(
      operationId = "uploadMyPhoto",
      summary = "Set the profile photo, replacing and deleting the previous one",
      description =
          "A JPEG, PNG or WebP of at most 5 MB. The type is read from the file's content, not its"
              + " name or declared type.",
      security = @SecurityRequirement(name = SECURITY))
  @ApiResponse(responseCode = "200", description = "The updated account")
  @ApiResponse(
      responseCode = "400",
      description = "Not a JPEG, PNG or WebP image, or no file; see fieldErrors",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @ApiResponse(
      responseCode = "413",
      description = "Larger than 5 MB",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @AccountProblems
  AccountResponse uploadPhoto(
      @AuthenticationPrincipal Jwt jwt,
      @RequestPart("file") @Schema(type = "string", format = "binary") MultipartFile file) {
    var id = accountId(jwt);
    current(id);
    // The declared size is checked first, so an oversized body is never read into memory.
    MediaService.requireWithinLimit(file.getSize());
    byte[] content;
    try {
      content = file.getBytes();
    } catch (IOException e) {
      throw new UncheckedIOException("Could not read the uploaded file", e);
    }
    if (content.length == 0) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST,
          "Choose an image to upload",
          Map.of("file", "Choose an image to upload"));
    }
    accounts.replacePhoto(id, content);
    return current(id);
  }

  @DeleteMapping("/photo")
  @Operation(
      operationId = "removeMyPhoto",
      summary = "Remove the profile photo; initials show again",
      description = "Idempotent.",
      security = @SecurityRequirement(name = SECURITY))
  @ApiResponse(responseCode = "200", description = "The updated account")
  @AccountProblems
  AccountResponse removePhoto(@AuthenticationPrincipal Jwt jwt) {
    var id = accountId(jwt);
    current(id);
    accounts.removePhoto(id);
    return current(id);
  }

  @GetMapping("/address")
  @Operation(
      operationId = "getMyAddress",
      summary = "The signed-in customer's saved service address",
      description =
          "Customers only. Saved here or when they book with saveAddress set; every field is unset"
              + " until then. Bookings keep their own copy, so changing it never changes a booking.",
      security = @SecurityRequirement(name = SECURITY))
  @ApiResponse(responseCode = "200", description = "The saved address")
  @AccountProblems
  SavedAddressResponse address(@AuthenticationPrincipal Jwt jwt) {
    var id = accountId(jwt);
    current(id);
    return accounts
        .savedAddress(id)
        .map(a -> new SavedAddressResponse(a.line1(), a.line2(), a.city(), a.postalCode()))
        .orElse(new SavedAddressResponse(null, null, null, null));
  }

  @PutMapping(path = "/address", consumes = MediaType.APPLICATION_JSON_VALUE)
  @Operation(
      operationId = "saveMyAddress",
      summary = "Replace the signed-in customer's saved service address",
      description = "Customers only. Bookings already made keep their own copy.",
      security = @SecurityRequirement(name = SECURITY))
  @ApiResponse(responseCode = "200", description = "The saved address")
  @ApiResponse(
      responseCode = "400",
      description = "Invalid input, or a city that isn't listed; see fieldErrors",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @AccountProblems
  SavedAddressResponse saveAddress(
      @AuthenticationPrincipal Jwt jwt, @Valid @RequestBody SaveAddressRequest body) {
    var id = accountId(jwt);
    current(id);
    var city =
        catalog
            .activeCityBySlug(body.citySlug().strip())
            .orElseThrow(() ->
                new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "Request validation failed",
                    Map.of("citySlug", "Choose from the listed cities")));
    var line2 = body.line2() == null || body.line2().isBlank() ? null : body.line2().strip();
    var address =
        new CustomerAddress(body.line1().strip(), line2, city.name(), body.postalCode().strip());
    accounts.saveAddress(id, address);
    return new SavedAddressResponse(
        address.line1(), address.line2(), address.city(), address.postalCode());
  }

  @Schema(name = "SavedAddress", description = "A customer's saved service address")
  record SavedAddressResponse(
      @Schema(example = "Flat 4B, Lake View Apartments") String line1,
      String line2,
      @Schema(example = "Kochi") String city,
      @Schema(example = "682001") String postalCode) {}

  @PostMapping(path = "/password", consumes = MediaType.APPLICATION_JSON_VALUE)
  @Operation(
      operationId = "changeMyPassword",
      summary = "Change the password and sign out every other session",
      description =
          "Needs the current password. Every session of the account ends, then this device gets a"
              + " fresh one, so the person stays signed in here. Other devices can no longer"
              + " refresh; their access tokens lapse within minutes.",
      security = @SecurityRequirement(name = SECURITY))
  @ApiResponse(
      responseCode = "200",
      description = "Password changed; the new session for this device",
      headers =
          @Header(
              name = HttpHeaders.SET_COOKIE,
              description = RefreshCookies.SET_COOKIE_DESCRIPTION))
  @ApiResponse(
      responseCode = "400",
      description = "Wrong current password (fieldErrors.currentPassword), or an invalid new one",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @ApiResponse(
      responseCode = "429",
      description = "Too many wrong current passwords; try again after Retry-After",
      headers =
          @Header(
              name = HttpHeaders.RETRY_AFTER,
              description = "Seconds until another attempt is allowed",
              schema = @Schema(type = "integer")),
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @AccountProblems
  ResponseEntity<AuthResponse> changePassword(
      @AuthenticationPrincipal Jwt jwt,
      @Valid @RequestBody ChangePasswordRequest body,
      HttpServletRequest request) {
    var id = accountId(jwt);
    current(id);
    var client =
        new AuthService.ClientInfo(
            request.getHeader(HttpHeaders.USER_AGENT), request.getRemoteAddr());
    var session = auth.changePassword(id, body.currentPassword(), body.newPassword(), client);
    return cookies.respond(ResponseEntity.ok(), session);
  }

  /** The account behind the token, refusing one that is gone or suspended. */
  private AccountResponse current(UUID id) {
    var standing = accounts.find(id).orElseThrow(MeController::unauthorized);
    if (standing.suspended()) {
      throw new ApiException(HttpStatus.FORBIDDEN, "This account is suspended");
    }
    return AccountResponse.from(standing.account());
  }

  /** A validly signed token whose subject is not an account id is still not a session. */
  private static UUID accountId(Jwt jwt) {
    try {
      return UUID.fromString(jwt.getSubject());
    } catch (IllegalArgumentException | NullPointerException e) {
      throw unauthorized();
    }
  }

  private static ApiException unauthorized() {
    return new ApiException(HttpStatus.UNAUTHORIZED, "Authentication is required");
  }
}
