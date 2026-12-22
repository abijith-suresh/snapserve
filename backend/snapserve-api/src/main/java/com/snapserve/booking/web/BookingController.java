package com.snapserve.booking.web;

import com.snapserve.account.AccountService;
import com.snapserve.booking.BookingGroup;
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
@Tag(name = "Bookings", description = "Booking requests, their status, and moving them along")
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
      summary = "The signed-in account's bookings",
      description =
          "A customer's own requests, or a pro's bookings. Without a group, all of them, latest"
              + " start first. PAST lists latest first and includes confirmed jobs that have ended"
              + " but aren't marked completed yet; TO_COMPLETE lists only those. The other groups"
              + " list soonest first.",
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
      @Parameter(description = "Only this group of bookings") @RequestParam(required = false)
          BookingGroup group,
      @Parameter(description = "Page number, from 0") @RequestParam(required = false) Integer page,
      @Parameter(description = "Page size, 1 to 50; default 10") @RequestParam(required = false)
          Integer size) {
    var paging = Paging.of(page, size, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
    var zone = scheduling.zone();
    return PageResponse.from(
        bookings.list(activeAccount(jwt), group, paging), view -> BookingResponse.from(view, zone));
  }

  @GetMapping("/counts")
  @Operation(
      operationId = "countMyBookings",
      summary = "How many of the signed-in account's bookings are open",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "200", description = "The counts")
  @SignedInResponses
  BookingCountsResponse counts(@AuthenticationPrincipal Jwt jwt) {
    return BookingCountsResponse.from(bookings.counts(activeAccount(jwt)));
  }

  @PostMapping("/{bookingId}/accept")
  @Operation(
      operationId = "acceptBooking",
      summary = "Accept a request",
      description = "The booked pro only, before the start. REQUESTED becomes CONFIRMED.",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "200", description = "The confirmed booking")
  @TransitionResponses
  BookingResponse accept(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID bookingId) {
    return BookingResponse.from(bookings.accept(activeAccount(jwt), bookingId), scheduling.zone());
  }

  @PostMapping(path = "/{bookingId}/decline")
  @Operation(
      operationId = "declineBooking",
      summary = "Decline a request, with an optional note",
      description =
          "The booked pro only, before the start. REQUESTED becomes DECLINED and the time is free"
              + " again.",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "200", description = "The declined booking")
  @ApiResponse(
      responseCode = "400",
      description = "A note that is too long; see fieldErrors",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @TransitionResponses
  BookingResponse decline(
      @AuthenticationPrincipal Jwt jwt,
      @PathVariable UUID bookingId,
      @Valid @RequestBody(required = false) DeclineBookingRequest body) {
    var note = body == null ? null : body.note();
    return BookingResponse.from(
        bookings.decline(activeAccount(jwt), bookingId, note), scheduling.zone());
  }

  @PostMapping(path = "/{bookingId}/cancel")
  @Operation(
      operationId = "cancelBooking",
      summary = "Cancel a booking",
      description =
          "The customer cancels a REQUESTED or CONFIRMED booking before it starts, with an"
              + " optional reason. The pro cancels a CONFIRMED booking with a required reason, and"
              + " declines requests instead. The time is free again.",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "200", description = "The cancelled booking")
  @ApiResponse(
      responseCode = "400",
      description = "A missing reason from the pro, or one that is too long; see fieldErrors",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @TransitionResponses
  BookingResponse cancel(
      @AuthenticationPrincipal Jwt jwt,
      @PathVariable UUID bookingId,
      @Valid @RequestBody(required = false) CancelBookingRequest body) {
    var reason = body == null ? null : body.reason();
    var expected = body == null ? null : body.expectedStatus();
    return BookingResponse.from(
        bookings.cancel(activeAccount(jwt), bookingId, reason, expected), scheduling.zone());
  }

  @PostMapping("/{bookingId}/complete")
  @Operation(
      operationId = "completeBooking",
      summary = "Mark a job completed",
      description =
          "The booked pro only, once the scheduled end has passed. CONFIRMED becomes COMPLETED.",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "200", description = "The completed booking")
  @TransitionResponses
  BookingResponse complete(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID bookingId) {
    return BookingResponse.from(
        bookings.complete(activeAccount(jwt), bookingId), scheduling.zone());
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
