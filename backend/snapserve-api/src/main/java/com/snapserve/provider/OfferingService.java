package com.snapserve.provider;

import com.snapserve.catalog.CatalogService;
import com.snapserve.catalog.CategorySummary;
import com.snapserve.shared.exception.ApiException;
import java.math.BigDecimal;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * A signed-in pro's offerings: list, create, edit, pause and resume. Every rule is checked here
 * against the offering as it would be stored, so a partial edit is judged on its result.
 */
@Service
public class OfferingService {

  static final int TITLE_MAX = 120;
  static final int DESCRIPTION_MAX = 2000;
  static final int STEP_MINUTES = 30;

  /** Matches the choices the web app offers; the table allows up to a day. */
  static final int MAX_MINUTES = 12 * 60;

  static final BigDecimal MAX_PRICE = new BigDecimal("1000000");

  static final String TITLE_TAKEN = "You already have a service with this title";
  static final String NOT_FOUND = "There is no such service";
  static final String NOT_YOURS = "This service belongs to another pro";
  private static final String TITLE_INDEX = "service_offerings_provider_title_key";
  static final String STEPS = "Use 30-minute steps, from 30 minutes to 12 hours";

  private final ServiceOfferingRepository offerings;
  private final ProviderProfileRepository profiles;
  private final CatalogService catalog;
  private final ProviderSetupService setup;

  OfferingService(
      ServiceOfferingRepository offerings,
      ProviderProfileRepository profiles,
      CatalogService catalog,
      ProviderSetupService setup) {
    this.offerings = offerings;
    this.profiles = profiles;
    this.catalog = catalog;
    this.setup = setup;
  }

  @Transactional(readOnly = true)
  public List<OfferingView> list(UUID providerId) {
    var own = offerings.findForProvider(providerId);
    var categories = catalog.categories(own.stream().map(o -> o.state().categoryId()).toList());
    return own.stream().map(o -> view(o, categories.get(o.state().categoryId()))).toList();
  }

  /**
   * @throws ApiException 400 with field errors for invalid input; 409 with a field error on {@code
   *     title} when the pro already has a service with that title, ignoring case
   */
  @Transactional
  public OfferingView create(UUID providerId, OfferingChanges input) {
    var state = merge(null, input);
    validate(providerId, null, null, state);
    var offering = save(new ServiceOffering(providerId, state));
    setup.recordProgress(providerId);
    return view(offering);
  }

  /**
   * Applies the fields that are set. Switching the pricing type drops the old type's duration, so
   * the new one's must be given.
   *
   * @throws ApiException 404 for an unknown offering, 403 for another pro's, and as {@link #create}
   *     for invalid input
   */
  @Transactional
  public OfferingView update(UUID providerId, UUID offeringId, OfferingChanges input) {
    // Edits queue behind bookings in progress (see BookingTermsService#lockForBooking): a booking
    // checks the customer saw the current terms, and they stay current until it commits. No lock
    // timeout here: the wait is at most one booking transaction, which bounds its own lock waits
    // at BookingService.LOCK_TIMEOUT and holds the pro only for a few short statements.
    profiles.findByIdForUpdate(providerId);
    var offering =
        offerings
            .findById(offeringId)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, NOT_FOUND));
    if (!offering.providerId().equals(providerId)) {
      throw new ApiException(HttpStatus.FORBIDDEN, NOT_YOURS);
    }
    var current = offering.state();
    var state = merge(current, input);
    validate(providerId, offeringId, current, state);
    offering.apply(state);
    save(offering);
    setup.recordProgress(providerId);
    return view(offering);
  }

  /** The offering after applying {@code input} to {@code current} (null when creating). */
  private static OfferingState merge(OfferingState current, OfferingChanges input) {
    var pricingType = pick(input.pricingType(), current == null ? null : current.pricingType());
    var keepDurations = current != null && current.pricingType() == pricingType;
    return new OfferingState(
        pick(input.categoryId(), current == null ? null : current.categoryId()),
        pick(strip(input.title()), current == null ? null : current.title()),
        input.description() == null
            ? (current == null ? null : current.description())
            : blankToNull(input.description()),
        pricingType,
        pick(input.price(), current == null ? null : current.price()),
        pick(input.durationMinutes(), keepDurations ? current.durationMinutes() : null),
        pick(
            input.minimumDurationMinutes(),
            keepDurations ? current.minimumDurationMinutes() : null),
        pick(input.active(), current == null || current.active()));
  }

  private void validate(
      UUID providerId, UUID offeringId, OfferingState current, OfferingState state) {
    Map<String, String> errors = new LinkedHashMap<>();

    if (state.categoryId() == null) {
      errors.put("categoryId", "Choose a category");
    } else if (needsActiveCategory(current, state)
        && !catalog.category(state.categoryId()).map(CategorySummary::active).orElse(false)) {
      errors.put("categoryId", "Choose one of the listed categories");
    }

    if (state.title() == null || state.title().isEmpty()) {
      errors.put("title", "Give the service a title");
    } else if (state.title().length() > TITLE_MAX) {
      errors.put("title", "Use at most " + TITLE_MAX + " characters");
    }

    if (state.description() != null && state.description().length() > DESCRIPTION_MAX) {
      errors.put("description", "Use at most " + DESCRIPTION_MAX + " characters");
    }

    if (state.price() == null) {
      errors.put("price", "Enter a price");
    } else if (state.price().signum() <= 0) {
      errors.put("price", "Enter an amount above ₹0");
    } else if (state.price().compareTo(MAX_PRICE) > 0) {
      errors.put("price", "Use at most ₹10,00,000");
    } else if (state.price().stripTrailingZeros().scale() > 2) {
      errors.put("price", "Use at most two decimal places");
    }

    if (state.pricingType() == null) {
      errors.put("pricingType", "Choose a fixed price or an hourly rate");
    } else if (state.pricingType() == PricingType.FIXED) {
      checkDuration(errors, "durationMinutes", state.durationMinutes(), "Choose how long it takes");
      if (state.minimumDurationMinutes() != null) {
        errors.put("minimumDurationMinutes", "Only hourly services have a minimum length");
      }
    } else {
      checkDuration(
          errors,
          "minimumDurationMinutes",
          state.minimumDurationMinutes(),
          "Choose the shortest booking you take");
      if (state.durationMinutes() != null) {
        errors.put("durationMinutes", "Only fixed-price services have a set length");
      }
    }

    if (!errors.isEmpty()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Request validation failed", errors);
    }

    var taken =
        offeringId == null
            ? offerings.titleTaken(providerId, state.title())
            : offerings.titleTakenByAnother(providerId, state.title(), offeringId);
    if (taken) {
      throw titleTaken();
    }
  }

  /**
   * A new offering, a changed category, and resuming a paused offering all need an active category.
   * Other edits to an offering whose category was retired are still allowed.
   */
  private static boolean needsActiveCategory(OfferingState current, OfferingState state) {
    return current == null
        || !current.categoryId().equals(state.categoryId())
        || (state.active() && !current.active());
  }

  private static void checkDuration(
      Map<String, String> errors, String field, Integer minutes, String missing) {
    if (minutes == null) {
      errors.put(field, missing);
    } else if (minutes < STEP_MINUTES || minutes > MAX_MINUTES || minutes % STEP_MINUTES != 0) {
      errors.put(field, STEPS);
    }
  }

  private ServiceOffering save(ServiceOffering offering) {
    try {
      // Flush now so a concurrent save with the same title fails here, as a 409.
      return offerings.saveAndFlush(offering);
    } catch (DataIntegrityViolationException e) {
      if (String.valueOf(e.getMostSpecificCause().getMessage()).contains(TITLE_INDEX)) {
        throw titleTaken();
      }
      throw e;
    }
  }

  private static ApiException titleTaken() {
    return new ApiException(HttpStatus.CONFLICT, TITLE_TAKEN, Map.of("title", TITLE_TAKEN));
  }

  private OfferingView view(ServiceOffering offering) {
    var categoryId = offering.state().categoryId();
    return view(offering, catalog.category(categoryId).orElseThrow());
  }

  private static OfferingView view(ServiceOffering offering, CategorySummary category) {
    var state = offering.state();
    return new OfferingView(
        offering.id(),
        category,
        state.title(),
        state.description(),
        state.pricingType(),
        state.price(),
        offering.currency(),
        state.durationMinutes(),
        state.minimumDurationMinutes(),
        state.active(),
        offering.createdAt(),
        offering.updatedAt());
  }

  private static <T> T pick(T given, T fallback) {
    return given != null ? given : fallback;
  }

  private static String strip(String value) {
    return value == null ? null : value.strip();
  }

  private static String blankToNull(String value) {
    return value.isBlank() ? null : value.strip();
  }

  /**
   * Fields to set on an offering; null leaves a field as it is (or unset, when creating). An empty
   * description clears it.
   */
  public record OfferingChanges(
      UUID categoryId,
      String title,
      String description,
      PricingType pricingType,
      BigDecimal price,
      Integer durationMinutes,
      Integer minimumDurationMinutes,
      Boolean active) {}

  /** A pro's own view of one of their offerings. */
  public record OfferingView(
      UUID id,
      CategorySummary category,
      String title,
      String description,
      PricingType pricingType,
      BigDecimal price,
      String currency,
      Integer durationMinutes,
      Integer minimumDurationMinutes,
      boolean active,
      Instant createdAt,
      Instant updatedAt) {}
}
