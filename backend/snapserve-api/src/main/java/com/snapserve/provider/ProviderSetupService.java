package com.snapserve.provider;

import com.snapserve.account.AccountService;
import com.snapserve.catalog.CatalogService;
import com.snapserve.catalog.CitySummary;
import com.snapserve.shared.exception.ApiException;
import java.time.Clock;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * A signed-in pro's own profile and onboarding progress. Onboarding is complete once the profile
 * basics, at least one city and at least one active offering are in place; it is recorded once and
 * never undone, so a pro who later pauses every offering is unlisted, not sent back through
 * onboarding.
 */
@Service
public class ProviderSetupService {

  static final String CITIES_UNKNOWN = "Choose from the listed cities";

  private final ProviderProfileRepository profiles;
  private final ServiceOfferingRepository offerings;
  private final ProviderProfileService visibility;
  private final AccountService accounts;
  private final CatalogService catalog;
  private final Clock clock;

  ProviderSetupService(
      ProviderProfileRepository profiles,
      ServiceOfferingRepository offerings,
      ProviderProfileService visibility,
      AccountService accounts,
      CatalogService catalog,
      Clock clock) {
    this.profiles = profiles;
    this.offerings = offerings;
    this.visibility = visibility;
    this.accounts = accounts;
    this.catalog = catalog;
    this.clock = clock;
  }

  @Transactional(readOnly = true)
  public ProfileView profile(UUID providerId) {
    return view(load(providerId));
  }

  /**
   * Replaces the profile, including the account's name and phone.
   *
   * @throws ApiException 400 with a field error on {@code cityIds} when a city is unknown, or newly
   *     added and inactive
   */
  @Transactional
  public ProfileView update(UUID providerId, ProfileUpdate update) {
    var profile = load(providerId);
    // A city the pro already serves may have been retired since; keeping it is not a new choice.
    var added = new HashSet<>(update.cityIds());
    added.removeAll(profile.cityIds());
    if (!catalog.areActiveCities(added)) {
      throw new ApiException(
          HttpStatus.BAD_REQUEST, "Request validation failed", Map.of("cityIds", CITIES_UNKNOWN));
    }
    accounts.updateContact(providerId, update.displayName(), update.phone());
    profile.update(
        update.headline().strip(),
        update.bio().strip(),
        update.yearsExperience(),
        update.cityIds());
    recordProgress(profile);
    return view(profile);
  }

  /** Marks onboarding complete if everything is in place. Called after every relevant change. */
  @Transactional
  void recordProgress(UUID providerId) {
    recordProgress(load(providerId));
  }

  private void recordProgress(ProviderProfile profile) {
    if (!profile.isOnboardingComplete()
        && profileComplete(profile)
        && offerings.existsByProviderIdAndActiveTrue(profile.getId())) {
      profile.completeOnboarding(clock.instant());
    }
  }

  private ProviderProfile load(UUID providerId) {
    // Every PROVIDER account gets a profile at sign-up, and the role is fixed.
    return profiles
        .findById(providerId)
        .orElseThrow(() -> new ApiException(HttpStatus.FORBIDDEN, "Only pros have a pro profile"));
  }

  private boolean profileComplete(ProviderProfile profile) {
    var contact = accounts.contact(profile.getId()).orElseThrow();
    return notBlank(profile.headline())
        && notBlank(profile.bio())
        && notBlank(contact.phone())
        && !profile.cityIds().isEmpty();
  }

  private ProfileView view(ProviderProfile profile) {
    var contact = accounts.contact(profile.getId()).orElseThrow();
    var hasActiveOffering = offerings.existsByProviderIdAndActiveTrue(profile.getId());
    return new ProfileView(
        profile.getId(),
        contact.displayName(),
        contact.photoMediaId(),
        profile.headline(),
        profile.bio(),
        contact.phone(),
        profile.yearsExperience(),
        catalog.cities(profile.cityIds()),
        new OnboardingStatus(
            profileComplete(profile), hasActiveOffering, profile.isOnboardingComplete()),
        profile.approvalStatus(),
        profile.sentBackReason(),
        visibility.isPubliclyVisible(profile, hasActiveOffering));
  }

  private static boolean notBlank(String value) {
    return value != null && !value.isBlank();
  }

  /** The new state of a profile, already checked for shape by the web layer. */
  public record ProfileUpdate(
      String displayName,
      String headline,
      String bio,
      String phone,
      Integer yearsExperience,
      Set<UUID> cityIds) {}

  /**
   * A pro's own view of their profile.
   *
   * @param approval null until onboarding is complete
   * @param sentBackReason why the admin sent the profile back; null unless they have
   */
  public record ProfileView(
      UUID id,
      String displayName,
      UUID photoMediaId,
      String headline,
      String bio,
      String phone,
      Integer yearsExperience,
      List<CitySummary> cities,
      OnboardingStatus onboarding,
      ApprovalStatus approval,
      String sentBackReason,
      boolean publiclyVisible) {}

  /**
   * Where the pro is in onboarding. {@code profileComplete} covers the basics and at least one
   * city; {@code complete} is recorded the first time everything was in place.
   */
  public record OnboardingStatus(
      boolean profileComplete, boolean hasActiveOffering, boolean complete) {}
}
