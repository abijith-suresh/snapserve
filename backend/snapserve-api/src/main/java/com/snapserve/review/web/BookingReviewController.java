package com.snapserve.review.web;

import com.snapserve.booking.web.BookingReviewResponse;
import com.snapserve.review.ReviewWritingService;
import com.snapserve.shared.web.ApiProblem;
import com.snapserve.shared.web.OpenApiConfig;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping(
    path = "/api/v1/bookings/{bookingId}/review",
    consumes = MediaType.APPLICATION_JSON_VALUE,
    produces = MediaType.APPLICATION_JSON_VALUE)
@Tag(name = "Reviews", description = "Reviewing completed jobs, and the pro's replies")
class BookingReviewController {

  private final ReviewWritingService reviews;
  private final SignedInAccount signedIn;

  BookingReviewController(ReviewWritingService reviews, SignedInAccount signedIn) {
    this.reviews = reviews;
    this.signedIn = signedIn;
  }

  @PostMapping
  @ResponseStatus(HttpStatus.CREATED)
  @Operation(
      operationId = "reviewBooking",
      summary = "Review a completed job",
      description =
          "The booking's customer, once. Reviews can't be edited or deleted. The pro is told.",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "201", description = "The review")
  @ApiResponse(
      responseCode = "400",
      description = "A missing or bad rating, or a comment that is too long; see fieldErrors",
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
      description = "A suspended account",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @ApiResponse(
      responseCode = "404",
      description = "No such booking, or the account isn't its customer",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @ApiResponse(
      responseCode = "409",
      description = "The job isn't completed, or is already reviewed",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  BookingReviewResponse review(
      @AuthenticationPrincipal Jwt jwt,
      @PathVariable UUID bookingId,
      @Valid @RequestBody CreateReviewRequest body) {
    return BookingReviewResponse.from(
        reviews.post(signedIn.id(jwt), bookingId, body.rating(), body.comment()));
  }

  @PostMapping("/reply")
  @ResponseStatus(HttpStatus.CREATED)
  @Operation(
      operationId = "replyToReview",
      summary = "Reply to a review, publicly",
      description =
          "The booking's pro, once. Replies can't be edited or deleted, and a hidden review can't"
              + " be replied to.",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "201", description = "The review with its reply")
  @ApiResponse(
      responseCode = "400",
      description = "An empty reply, or one that is too long; see fieldErrors",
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
      description = "A suspended account",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @ApiResponse(
      responseCode = "404",
      description = "No such booking, or the account isn't its pro",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @ApiResponse(
      responseCode = "409",
      description = "There is no review, it is hidden, or it already has a reply",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  BookingReviewResponse reply(
      @AuthenticationPrincipal Jwt jwt,
      @PathVariable UUID bookingId,
      @Valid @RequestBody CreateReplyRequest body) {
    return BookingReviewResponse.from(reviews.reply(signedIn.id(jwt), bookingId, body.body()));
  }

  record CreateReviewRequest(
      @Schema(requiredMode = RequiredMode.REQUIRED, minimum = "1", maximum = "5", example = "5")
          @NotNull(message = "Choose a rating")
          @Min(value = 1, message = "Choose a rating from 1 to 5")
          @Max(value = 5, message = "Choose a rating from 1 to 5")
          Integer rating,
      @Schema(description = "Optional; blank means none")
          @Size(max = 1000, message = "Use at most 1000 characters")
          String comment) {}

  record CreateReplyRequest(
      @Schema(requiredMode = RequiredMode.REQUIRED)
          @NotBlank(message = "Write a reply")
          @Size(max = 1000, message = "Use at most 1000 characters")
          String body) {}
}
