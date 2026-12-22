package com.snapserve.booking.web;

import com.snapserve.booking.BookingReview;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import java.time.Instant;
import java.util.UUID;

@Schema(name = "BookingReview", description = "A review as the booking's customer and pro see it")
public record BookingReviewResponse(
    @Schema(requiredMode = RequiredMode.REQUIRED) UUID id,
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "5") int rating,
    String comment,
    @Schema(requiredMode = RequiredMode.REQUIRED) Instant createdAt,
    @Schema(
            requiredMode = RequiredMode.REQUIRED,
            description =
                "An admin hid it: it is off the pro's public page and out of their rating, and"
                    + " can't be replied to")
        boolean hidden,
    @Schema(description = "The pro's public reply, if any") Reply reply) {

  /** The response for a review, or null for none. */
  public static BookingReviewResponse from(BookingReview review) {
    if (review == null) {
      return null;
    }
    return new BookingReviewResponse(
        review.id(),
        review.rating(),
        review.comment(),
        review.createdAt(),
        review.hidden(),
        review.reply() == null
            ? null
            : new Reply(review.reply().body(), review.reply().createdAt()));
  }

  @Schema(name = "BookingReviewReply")
  public record Reply(
      @Schema(requiredMode = RequiredMode.REQUIRED) String body,
      @Schema(requiredMode = RequiredMode.REQUIRED) Instant createdAt) {}
}
