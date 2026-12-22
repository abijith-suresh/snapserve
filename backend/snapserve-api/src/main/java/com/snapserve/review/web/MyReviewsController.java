package com.snapserve.review.web;

import com.snapserve.booking.BookingReviews;
import com.snapserve.booking.BookingService;
import com.snapserve.booking.web.BookingReviewResponse;
import com.snapserve.review.ReviewService;
import com.snapserve.review.ReviewService.ReceivedReview;
import com.snapserve.shared.Paging;
import com.snapserve.shared.SchedulingProperties;
import com.snapserve.shared.web.ApiProblem;
import com.snapserve.shared.web.OpenApiConfig;
import com.snapserve.shared.web.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.Instant;
import java.util.UUID;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Tag(name = "Reviews")
class MyReviewsController {

  static final int DEFAULT_PAGE_SIZE = 10;
  static final int MAX_PAGE_SIZE = 50;

  private final ReviewService reviews;
  private final BookingReviews bookingReviews;
  private final BookingService bookings;
  private final SignedInAccount signedIn;
  private final SchedulingProperties scheduling;

  MyReviewsController(
      ReviewService reviews,
      BookingReviews bookingReviews,
      BookingService bookings,
      SignedInAccount signedIn,
      SchedulingProperties scheduling) {
    this.reviews = reviews;
    this.bookingReviews = bookingReviews;
    this.bookings = bookings;
    this.signedIn = signedIn;
    this.scheduling = scheduling;
  }

  @GetMapping(path = "/api/v1/providers/me/reviews", produces = MediaType.APPLICATION_JSON_VALUE)
  @Operation(
      operationId = "listMyReviews",
      summary = "The signed-in pro's reviews",
      description =
          "Those waiting for a reply first, then the rest, newest first in each. Hidden reviews are"
              + " included and marked.",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "200", description = "One page of reviews")
  @ApiResponse(
      responseCode = "400",
      description = "A bad page or size; see fieldErrors",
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
      description = "Not a pro, or a suspended account",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  PageResponse<MyReviewResponse> mine(
      @AuthenticationPrincipal Jwt jwt,
      @Parameter(description = "Only those waiting for a reply") @RequestParam(required = false)
          boolean needsReply,
      @Parameter(description = "Page number, from 0") @RequestParam(required = false) Integer page,
      @Parameter(description = "Page size, 1 to 50; default 10") @RequestParam(required = false)
          Integer size) {
    var paging = Paging.of(page, size, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
    var received = reviews.receivedBy(signedIn.id(jwt), needsReply, paging);
    var ids = received.items().stream().map(ReceivedReview::bookingId).toList();
    var jobs = bookings.jobs(ids);
    var written = bookingReviews.forBookings(ids);
    var zone = scheduling.zone().getId();
    return PageResponse.from(
        received,
        item -> {
          var job = jobs.get(item.bookingId());
          return new MyReviewResponse(
              item.bookingId(),
              item.customerName(),
              job.serviceTitle(),
              job.scheduledStart(),
              zone,
              BookingReviewResponse.from(written.get(item.bookingId())));
        });
  }

  @Schema(name = "MyReview", description = "A review the signed-in pro received, and its job")
  record MyReviewResponse(
      @Schema(requiredMode = RequiredMode.REQUIRED) UUID bookingId,
      @Schema(requiredMode = RequiredMode.REQUIRED) String customerName,
      @Schema(requiredMode = RequiredMode.REQUIRED) String serviceTitle,
      @Schema(requiredMode = RequiredMode.REQUIRED) Instant scheduledStart,
      @Schema(requiredMode = RequiredMode.REQUIRED, example = "Asia/Kolkata") String timeZone,
      @Schema(requiredMode = RequiredMode.REQUIRED) BookingReviewResponse review) {}
}
