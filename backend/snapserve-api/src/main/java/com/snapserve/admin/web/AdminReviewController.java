package com.snapserve.admin.web;

import com.snapserve.review.ReviewModerationService;
import com.snapserve.review.ReviewModerationService.ModeratedReview;
import com.snapserve.review.ReviewModerationService.Visibility;
import com.snapserve.shared.Paging;
import com.snapserve.shared.web.OpenApiConfig;
import com.snapserve.shared.web.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.Instant;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/admin/reviews")
@Tag(name = "Admin")
class AdminReviewController {

  static final int DEFAULT_PAGE_SIZE = 10;
  static final int MAX_PAGE_SIZE = 50;

  private final ReviewModerationService reviews;

  AdminReviewController(ReviewModerationService reviews) {
    this.reviews = reviews;
  }

  @GetMapping(produces = MediaType.APPLICATION_JSON_VALUE)
  @Operation(
      operationId = "listAdminReviews",
      summary = "Reviews, newest first",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "200", description = "One page of reviews")
  @BadRequestResponse
  @AdminResponses
  PageResponse<AdminReviewResponse> list(
      @RequestParam(defaultValue = "ALL") Visibility visibility,
      @RequestParam(required = false) Integer page,
      @RequestParam(required = false) Integer size) {
    var paging = Paging.of(page, size, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
    return PageResponse.from(reviews.list(visibility, paging), AdminReviewResponse::from);
  }

  @PutMapping("/{reviewId}/hidden")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @Operation(
      operationId = "hideReview",
      summary = "Hide a review from the pro's page and rating",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "204", description = "The review is hidden")
  @ProblemResponse
  @AdminResponses
  void hide(@PathVariable UUID reviewId, @AuthenticationPrincipal Jwt jwt) {
    reviews.hide(reviewId, UUID.fromString(jwt.getSubject()));
  }

  @DeleteMapping("/{reviewId}/hidden")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @Operation(
      operationId = "unhideReview",
      summary = "Show a hidden review again",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "204", description = "The review is visible")
  @ProblemResponse
  @AdminResponses
  void unhide(@PathVariable UUID reviewId) {
    reviews.unhide(reviewId);
  }

  @Schema(name = "AdminReview")
  record AdminReviewResponse(
      @Schema(requiredMode = RequiredMode.REQUIRED) UUID id,
      @Schema(requiredMode = RequiredMode.REQUIRED) String customerName,
      @Schema(requiredMode = RequiredMode.REQUIRED) UUID proId,
      @Schema(requiredMode = RequiredMode.REQUIRED) String proName,
      @Schema(requiredMode = RequiredMode.REQUIRED) int rating,
      String comment,
      @Schema(description = "The pro's reply, if any") String reply,
      @Schema(requiredMode = RequiredMode.REQUIRED) Instant createdAt,
      @Schema(description = "Unset while the review is visible") Instant hiddenAt,
      @Schema(description = "The admin who hid it") String hiddenByName) {

    static AdminReviewResponse from(ModeratedReview review) {
      return new AdminReviewResponse(
          review.id(),
          review.customerName(),
          review.providerId(),
          review.proName(),
          review.rating(),
          review.comment(),
          review.reply(),
          review.createdAt(),
          review.hiddenAt(),
          review.hiddenByName());
    }
  }
}
