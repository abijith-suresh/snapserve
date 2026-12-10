package com.snapserve.provider.web;

import com.snapserve.catalog.web.CategoryResponse;
import com.snapserve.catalog.web.CityResponse;
import com.snapserve.media.MediaService;
import com.snapserve.provider.PricingType;
import com.snapserve.provider.ProviderDirectory.PublicOffering;
import com.snapserve.provider.ProviderDirectory.PublicProfile;
import com.snapserve.provider.ProviderDirectory.RatingSummary;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Schema(name = "PublicProvider", description = "A listed pro's public page")
public record PublicProviderResponse(
    @Schema(requiredMode = RequiredMode.REQUIRED) UUID id,
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "Ravi Kumar") String displayName,
    @Schema(description = "Where the photo loads from; unset means show initials") String photoUrl,
    @Schema(requiredMode = RequiredMode.REQUIRED) String headline,
    @Schema(requiredMode = RequiredMode.REQUIRED) String bio,
    Integer yearsExperience,
    @Schema(requiredMode = RequiredMode.REQUIRED, description = "Marked Verified by an admin")
        boolean verified,
    @Schema(requiredMode = RequiredMode.REQUIRED, description = "When the pro joined")
        Instant memberSince,
    @Schema(requiredMode = RequiredMode.REQUIRED, description = "Cities served, in display order")
        List<CityResponse> cities,
    @Schema(
            requiredMode = RequiredMode.REQUIRED,
            description = "Active services, in the order the pro added them")
        List<PublicOfferingResponse> offerings,
    @Schema(requiredMode = RequiredMode.REQUIRED) RatingSummaryResponse rating,
    @Schema(
            requiredMode = RequiredMode.REQUIRED,
            description = "Whether the pro has working hours, so slots can be offered")
        boolean bookable,
    @Schema(
            requiredMode = RequiredMode.REQUIRED,
            description = "IANA zone to show times in",
            example = "Asia/Kolkata")
        String timeZone) {

  static PublicProviderResponse from(PublicProfile profile) {
    return new PublicProviderResponse(
        profile.id(),
        profile.displayName(),
        MediaService.urlFor(profile.photoMediaId()),
        profile.headline(),
        profile.bio(),
        profile.yearsExperience(),
        profile.verified(),
        profile.memberSince(),
        profile.cities().stream().map(CityResponse::from).toList(),
        profile.offerings().stream().map(PublicOfferingResponse::from).toList(),
        RatingSummaryResponse.from(profile.rating()),
        profile.bookable(),
        profile.timeZone().getId());
  }

  @Schema(name = "PublicOffering", description = "One of a pro's active services")
  public record PublicOfferingResponse(
      @Schema(requiredMode = RequiredMode.REQUIRED) UUID id,
      @Schema(requiredMode = RequiredMode.REQUIRED) CategoryResponse category,
      @Schema(requiredMode = RequiredMode.REQUIRED, example = "Fix a leaking tap") String title,
      String description,
      @Schema(requiredMode = RequiredMode.REQUIRED) PricingType pricingType,
      @Schema(
              requiredMode = RequiredMode.REQUIRED,
              description = "Fixed price, or hourly rate for HOURLY",
              example = "499")
          BigDecimal price,
      @Schema(requiredMode = RequiredMode.REQUIRED, example = "INR") String currency,
      @Schema(description = "Set for FIXED", example = "60") Integer durationMinutes,
      @Schema(description = "Set for HOURLY", example = "120") Integer minimumDurationMinutes) {

    static PublicOfferingResponse from(PublicOffering offering) {
      return new PublicOfferingResponse(
          offering.id(),
          CategoryResponse.from(offering.category()),
          offering.title(),
          offering.description(),
          offering.pricingType(),
          offering.price(),
          offering.currency(),
          offering.durationMinutes(),
          offering.minimumDurationMinutes());
    }
  }

  @Schema(name = "RatingSummary", description = "Visible reviews: the average and the spread")
  public record RatingSummaryResponse(
      @Schema(description = "1 to 5, two decimals; unset with no reviews", example = "4.75")
          BigDecimal average,
      @Schema(requiredMode = RequiredMode.REQUIRED, example = "12") long count,
      @Schema(requiredMode = RequiredMode.REQUIRED, description = "From 5 stars down to 1")
          List<StarCountResponse> distribution) {

    static RatingSummaryResponse from(RatingSummary summary) {
      return new RatingSummaryResponse(
          summary.average(),
          summary.count(),
          summary.distribution().stream()
              .map(s -> new StarCountResponse(s.stars(), s.count()))
              .toList());
    }
  }

  @Schema(name = "StarCount")
  public record StarCountResponse(
      @Schema(requiredMode = RequiredMode.REQUIRED, example = "5") int stars,
      @Schema(requiredMode = RequiredMode.REQUIRED, example = "9") long count) {}
}
