package com.snapserve.provider.web;

import com.snapserve.catalog.web.CityResponse;
import com.snapserve.media.MediaService;
import com.snapserve.provider.ApprovalStatus;
import com.snapserve.provider.ProviderSetupService.OnboardingStatus;
import com.snapserve.provider.ProviderSetupService.ProfileView;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import java.util.List;
import java.util.UUID;

@Schema(name = "ProviderProfile", description = "The signed-in pro's own profile")
public record ProviderProfileResponse(
    @Schema(requiredMode = RequiredMode.REQUIRED, description = "The pro's account id") UUID id,
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "Ravi Kumar") String displayName,
    @Schema(description = "Where the profile photo loads from; unset means show initials")
        String photoUrl,
    @Schema(description = "Unset until onboarding") String headline,
    @Schema(description = "Unset until onboarding") String bio,
    @Schema(description = "Unset until onboarding", example = "+91 98765 43210") String phone,
    Integer yearsExperience,
    @Schema(requiredMode = RequiredMode.REQUIRED, description = "Cities served, in display order")
        List<CityResponse> cities,
    @Schema(requiredMode = RequiredMode.REQUIRED) Onboarding onboarding,
    @Schema(
            nullable = true,
            description = "Where the admin's review stands; unset until onboarding is complete")
        ApprovalStatus approval,
    @Schema(nullable = true, description = "Why the profile was sent back; unset unless it was")
        String sentBackReason,
    @Schema(
            requiredMode = RequiredMode.REQUIRED,
            description =
                "Whether customers can find the profile: it is approved and has an active service")
        boolean publiclyVisible) {

  static ProviderProfileResponse from(ProfileView view) {
    return new ProviderProfileResponse(
        view.id(),
        view.displayName(),
        MediaService.urlFor(view.photoMediaId()),
        view.headline(),
        view.bio(),
        view.phone(),
        view.yearsExperience(),
        view.cities().stream().map(CityResponse::from).toList(),
        Onboarding.from(view.onboarding()),
        view.approval(),
        view.sentBackReason(),
        view.publiclyVisible());
  }

  @Schema(name = "OnboardingStatus", description = "How far the pro has got with set-up")
  public record Onboarding(
      @Schema(
              requiredMode = RequiredMode.REQUIRED,
              description = "Name, headline, bio, phone and at least one city are set")
          boolean profileComplete,
      @Schema(requiredMode = RequiredMode.REQUIRED, description = "At least one active service")
          boolean hasActiveOffering,
      @Schema(
              requiredMode = RequiredMode.REQUIRED,
              description =
                  "Onboarding was finished once. It stays true even if every service is paused"
                      + " later")
          boolean complete) {

    static Onboarding from(OnboardingStatus status) {
      return new Onboarding(
          status.profileComplete(), status.hasActiveOffering(), status.complete());
    }
  }
}
