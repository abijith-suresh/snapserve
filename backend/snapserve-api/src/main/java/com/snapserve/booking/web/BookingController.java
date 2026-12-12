package com.snapserve.booking.web;

import com.snapserve.account.AccountService;
import com.snapserve.booking.BookingService;
import com.snapserve.shared.Paging;
import com.snapserve.shared.SchedulingProperties;
import com.snapserve.shared.exception.ApiException;
import com.snapserve.shared.web.ApiProblem;
import com.snapserve.shared.web.OpenApiConfig;
import com.snapserve.shared.web.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

@RestController
@RequestMapping(path = "/api/v1/bookings", produces = MediaType.APPLICATION_JSON_VALUE)
@Tag(name = "Bookings", description = "Booking requests and their status")
class BookingController {

  static final int DEFAULT_PAGE_SIZE = 10;
  static final int MAX_PAGE_SIZE = 50;

  private final BookingService bookings;
  private final AccountService accounts;
  private final SchedulingProperties scheduling;

  BookingController(
      BookingService bookings, AccountService accounts, SchedulingProperties scheduling) {
    this.bookings = bookings;
    this.accounts = accounts;
    this.scheduling = scheduling;
  }

  @PostMapping(consumes = MediaType.APPLICATION_JSON_VALUE)
  @Operation(
      operationId = "requestBooking",
      summary = "Ask a pro for a time slot",
      description =
          "Customers only. The booking starts REQUESTED and keeps a copy of the service, the"
              + " price and the address. The start is checked again while the pro is locked, so"
              + " one slot can never be booked twice.",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "201", description = "The new booking request")
  @ApiResponse(
      responseCode = "400",
      description =
          "Invalid input, a length that doesn't fit the service, or a city the pro"
              + " doesn't work in; see fieldErrors",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @ApiResponse(
      responseCode = "401",
      description = "Missing, invalid or expired access token",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @ApiResponse(
      responseCode = "403",
      description = "Not a customer, or a suspended account",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @ApiResponse(
      responseCode = "404",
      description = "No such pro or service, or the pro isn't listed",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @ApiResponse(
      responseCode = "409",
      description =
          "The time is no longer free (fieldErrors.start), the service is paused"
              + " (fieldErrors.offeringId), the pro changed the service's terms (revisedQuote),"
              + " the pro takes no bookings, or the customer already has too many requests"
              + " waiting for an answer",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = BookingConflictProblem.class)))
  @ApiResponse(
      responseCode = "503",
      description = "The pro is busy with other bookings right now; try again in a moment",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  ResponseEntity<BookingResponse> request(
      @AuthenticationPrincipal Jwt jwt, @Valid @RequestBody CreateBookingRequest body) {
    var created = bookings.request(accountId(jwt), body.toNewBooking());
    var location =
        ServletUriComponentsBuilder.fromCurrentRequestUri()
            .path("/{id}")
            .buildAndExpand(created.booking().id())
            .toUri();
    return ResponseEntity.status(HttpStatus.CREATED)
        .location(location)
        .body(BookingResponse.from(created, scheduling.zone()));
  }

  @GetMapping
  @Operation(
      operationId = "listMyBookings",
      summary = "The signed-in account's bookings, latest start first",
      description = "A customer's own requests, or a pro's bookings.",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "200", description = "One page of bookings")
  @ApiResponse(
      responseCode = "400",
      description = "A bad page or size; see fieldErrors",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @SignedInResponses
  PageResponse<BookingResponse> list(
      @AuthenticationPrincipal Jwt jwt,
      @Parameter(description = "Page number, from 0") @RequestParam(required = false) Integer page,
      @Parameter(description = "Page size, 1 to 50; default 10") @RequestParam(required = false)
          Integer size) {
    var paging = Paging.of(page, size, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
    var zone = scheduling.zone();
    return PageResponse.from(
        bookings.list(activeAccount(jwt), paging), view -> BookingResponse.from(view, zone));
  }

  @GetMapping("/{bookingId}")
  @Operation(
      operationId = "getBooking",
      summary = "One of the signed-in account's bookings",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "200", description = "The booking")
  @ApiResponse(
      responseCode = "404",
      description = "No such booking, or the account is neither its customer nor its pro",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @SignedInResponses
  BookingResponse get(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID bookingId) {
    return BookingResponse.from(bookings.get(activeAccount(jwt), bookingId), scheduling.zone());
  }

  /** The account behind the token, refusing one that is gone or suspended. */
  private UUID activeAccount(Jwt jwt) {
    var id = accountId(jwt);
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

  /** A validly signed token whose subject is not an account id is still not a session. */
  private static UUID accountId(Jwt jwt) {
    try {
      return UUID.fromString(jwt.getSubject());
    } catch (IllegalArgumentException | NullPointerException e) {
      throw new ApiException(HttpStatus.UNAUTHORIZED, "Authentication is required");
    }
  }
}
