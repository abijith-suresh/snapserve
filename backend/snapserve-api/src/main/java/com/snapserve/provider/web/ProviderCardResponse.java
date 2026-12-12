package com.snapserve.provider.web;

import com.snapserve.catalog.web.CategoryResponse;
import com.snapserve.catalog.web.CityResponse;
import com.snapserve.media.MediaService;
import com.snapserve.provider.PricingType;
import com.snapserve.provider.ProviderDirectory.ProviderCard;
import com.snapserve.provider.ProviderDirectory.Rating;
import com.snapserve.provider.ProviderDirectory.StartingPrice;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import java.math.BigDecimal;
import java.util.List;
import java.util.UUID;

@Schema(name = "ProviderCard", description = "A listed pro, as a search result")
public record ProviderCardResponse(
    @Schema(requiredMode = RequiredMode.REQUIRED) UUID id,
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "Ravi Kumar") String displayName,
    @Schema(description = "Where the photo loads from; unset means show initials") String photoUrl,
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "Licensed plumber for leaks")
        String headline,
    Integer yearsExperience,
    @Schema(requiredMode = RequiredMode.REQUIRED, description = "Marked Verified by an admin")
        boolean verified,
    @Schema(requiredMode = RequiredMode.REQUIRED, description = "Cities served, in display order")
        List<CityResponse> cities,
    @Schema(
            requiredMode = RequiredMode.REQUIRED,
            description = "Categories of the pro's active services, in display order")
        List<CategoryResponse> categories,
    @Schema(requiredMode = RequiredMode.REQUIRED) StartingPriceResponse startingPrice,
    @Schema(requiredMode = RequiredMode.REQUIRED) RatingResponse rating,
    @Schema(
            requiredMode = RequiredMode.REQUIRED,
            description = "Whether the pro has working hours, so customers can book them")
        boolean bookable) {

  static ProviderCardResponse from(ProviderCard card) {
    return new ProviderCardResponse(
        card.id(),
        card.displayName(),
        MediaService.urlFor(card.photoMediaId()),
        card.headline(),
        card.yearsExperience(),
        card.verified(),
        card.cities().stream().map(CityResponse::from).toList(),
        card.categories().stream().map(CategoryResponse::from).toList(),
        StartingPriceResponse.from(card.startingPrice()),
        RatingResponse.from(card.rating()),
        card.bookable());
  }

  @Schema(
      name = "StartingPrice",
      description =
          "The pro's cheapest job, within the searched category if there is one. Search sorts on"
              + " amount")
  public record StartingPriceResponse(
      @Schema(
              requiredMode = RequiredMode.REQUIRED,
              description =
                  "The fixed price, or for hourly work the rate times the shortest booking",
              example = "499")
          BigDecimal amount,
      @Schema(requiredMode = RequiredMode.REQUIRED, example = "INR") String currency,
      @Schema(requiredMode = RequiredMode.REQUIRED) PricingType pricingType,
      @Schema(
              types = {"number", "null"},
              description = "The hourly rate; set for HOURLY, null for FIXED",
              example = "450")
          BigDecimal rate,
      @Schema(
              requiredMode = RequiredMode.REQUIRED,
              description = "How long a FIXED job takes, or the shortest HOURLY booking",
              example = "60")
          int durationMinutes) {

    static StartingPriceResponse from(StartingPrice price) {
      return new StartingPriceResponse(
          price.amount(), price.currency(), price.pricingType(), price.rate(), price.minutes());
    }
  }

  @Schema(name = "Rating", description = "Average of the pro's visible reviews")
  public record RatingResponse(
      @Schema(description = "1 to 5, two decimals; unset with no reviews", example = "4.75")
          BigDecimal average,
      @Schema(requiredMode = RequiredMode.REQUIRED, example = "12") long count) {

    static RatingResponse from(Rating rating) {
      return new RatingResponse(rating.average(), rating.count());
    }
  }
}
