package com.snapserve.review.web;

import com.snapserve.provider.ProviderProfileService;
import com.snapserve.review.ReviewService;
import com.snapserve.review.ReviewService.PublicReview;
import com.snapserve.shared.Paging;
import com.snapserve.shared.exception.ApiException;
import com.snapserve.shared.web.ApiProblem;
import com.snapserve.shared.web.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.Instant;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Tag(name = "Discovery")
class ProviderReviewsController {

  static final int DEFAULT_PAGE_SIZE = 5;
  static final int MAX_PAGE_SIZE = 20;

  private final ReviewService reviews;
  private final ProviderProfileService providers;

  ProviderReviewsController(ReviewService reviews, ProviderProfileService providers) {
    this.reviews = reviews;
    this.providers = providers;
  }

  @GetMapping(
      path = "/api/v1/providers/{providerId}/reviews",
      produces = MediaType.APPLICATION_JSON_VALUE)
  @Operation(
      operationId = "listProviderReviews",
      summary = "A listed pro's reviews, newest first",
      description = "Hidden reviews are left out.")
  @ApiResponse(responseCode = "200", description = "One page of reviews")
  @ApiResponse(
      responseCode = "400",
      description = "A bad page or size; see fieldErrors",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @ApiResponse(
      responseCode = "404",
      description = "No such pro, or the pro isn't listed",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  PageResponse<ReviewResponse> reviews(
      @PathVariable UUID providerId,
      @Parameter(description = "Page number, from 0") @RequestParam(required = false) Integer page,
      @Parameter(description = "Page size, 1 to 20; default 5") @RequestParam(required = false)
          Integer size) {
    var paging = Paging.of(page, size, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
    if (!providers.isPubliclyVisible(providerId)) {
      throw new ApiException(HttpStatus.NOT_FOUND, "There is no such pro");
    }
    return PageResponse.from(reviews.forProvider(providerId, paging), ReviewResponse::from);
  }

  @Schema(name = "Review", description = "A customer's review of a completed job")
  record ReviewResponse(
      @Schema(requiredMode = RequiredMode.REQUIRED) UUID id,
      @Schema(
              requiredMode = RequiredMode.REQUIRED,
              description = "First name and initial",
              example = "Asha R.")
          String authorName,
      @Schema(requiredMode = RequiredMode.REQUIRED, example = "5") int rating,
      String comment,
      @Schema(requiredMode = RequiredMode.REQUIRED) Instant createdAt,
      @Schema(description = "The pro's public reply, if any") ReplyResponse reply) {

    static ReviewResponse from(PublicReview review) {
      return new ReviewResponse(
          review.id(),
          review.authorName(),
          review.rating(),
          review.comment(),
          review.createdAt(),
          review.reply() == null
              ? null
              : new ReplyResponse(review.reply().body(), review.reply().createdAt()));
    }
  }

  @Schema(name = "ReviewReply")
  record ReplyResponse(
      @Schema(requiredMode = RequiredMode.REQUIRED) String body,
      @Schema(requiredMode = RequiredMode.REQUIRED) Instant createdAt) {}
}
