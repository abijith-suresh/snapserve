package com.snapserve.provider;

import com.snapserve.catalog.CatalogService;
import com.snapserve.catalog.CategorySummary;
import com.snapserve.catalog.CitySummary;
import com.snapserve.provider.WorkingHoursService.Range;
import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * What the booking module needs to know about a pro and their services to take a booking. The
 * provider module owns these rules; the booking module only reads them through here.
 */
@Service
public class BookingTermsService {

  private final ProviderProfileRepository profiles;
  private final ServiceOfferingRepository offerings;
  private final ProviderProfileService visibility;
  private final WorkingHoursService workingHours;
  private final CatalogService catalog;

  BookingTermsService(
      ProviderProfileRepository profiles,
      ServiceOfferingRepository offerings,
      ProviderProfileService visibility,
      WorkingHoursService workingHours,
      CatalogService catalog) {
    this.profiles = profiles;
    this.offerings = offerings;
    this.visibility = visibility;
    this.workingHours = workingHours;
    this.catalog = catalog;
  }

  /**
   * Locks the pro's row until the caller's transaction ends, then reads their terms. Two bookings
   * for one pro, and a booking and a change to the pro's working hours, therefore run one after the
   * other: whatever the caller checks against these terms and the pro's bookings stays true until
   * it commits.
   *
   * @return empty when there is no such pro
   */
  @Transactional(propagation = Propagation.MANDATORY)
  public Optional<ProviderTerms> lockForBooking(UUID providerId) {
    return profiles
        .findByIdForUpdate(providerId)
        .map(profile ->
            new ProviderTerms(
                providerId,
                visibility.isPubliclyVisible(profile, visibility.hasActiveOffering(providerId)),
                catalog.cities(profile.cityIds()),
                workingHours.hours(providerId)));
  }

  /** One of the pro's services, active or paused; empty when the pro has no such service. */
  @Transactional(readOnly = true)
  public Optional<OfferingTerms> offering(UUID providerId, UUID offeringId) {
    return offerings
        .findById(offeringId)
        .filter(offering -> offering.providerId().equals(providerId))
        .map(offering -> {
          var state = offering.state();
          return new OfferingTerms(
              offering.id(),
              catalog.category(state.categoryId()).orElseThrow(),
              state.title(),
              state.pricingType(),
              state.price(),
              offering.currency(),
              state.durationMinutes(),
              state.minimumDurationMinutes(),
              state.active());
        });
  }

  /**
   * A pro as the booking flow sees them.
   *
   * @param listed whether customers may see the pro at all
   * @param cities the cities the pro works in
   * @param hours the pro's weekly working hours; empty when they take no bookings
   */
  public record ProviderTerms(
      UUID providerId, boolean listed, List<CitySummary> cities, List<Range> hours) {}

  /**
   * A service as it stands at booking time: what the booking copies.
   *
   * @param price the fixed price for FIXED, the hourly rate for HOURLY
   */
  public record OfferingTerms(
      UUID id,
      CategorySummary category,
      String title,
      PricingType pricingType,
      BigDecimal price,
      String currency,
      Integer durationMinutes,
      Integer minimumDurationMinutes,
      boolean active) {}
}
