package com.snapserve.booking;

import com.snapserve.provider.BookingTermsService.OfferingTerms;
import com.snapserve.provider.PricingType;
import com.snapserve.shared.exception.ApiException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Map;
import org.springframework.http.HttpStatus;

/**
 * How long a job is booked for and what it costs. Pure, so the pricing rules are unit-tested
 * directly.
 *
 * <ul>
 *   <li>FIXED: the service's own length and price. A length sent along must match it.
 *   <li>HOURLY: the customer picks the length, at least the service's minimum, in 30-minute steps
 *       up to 12 hours; the price is the hourly rate times the hours, rounded to the paisa, and is
 *       an estimate.
 * </ul>
 *
 * @param estimate true for hourly work, whose final bill depends on the time actually taken
 */
public record Quote(int durationMinutes, BigDecimal price, boolean estimate) {

  static final String HOURS_REQUIRED = "Choose how long you need";
  static final String FIXED_LENGTH = "This service has a set length";
  static final String STEPS = "Use 30-minute steps, up to 12 hours";

  static String tooShort(int minimum) {
    return "Book at least " + describe(minimum) + " for this service";
  }

  /**
   * @throws ApiException 400 with a field error on {@code durationMinutes} when the length doesn't
   *     fit the service
   */
  public static Quote of(OfferingTerms offering, Integer requestedMinutes) {
    if (offering.pricingType() == PricingType.FIXED) {
      int minutes = offering.durationMinutes();
      if (requestedMinutes != null && requestedMinutes != minutes) {
        throw invalid(FIXED_LENGTH);
      }
      return new Quote(minutes, offering.price().setScale(2, RoundingMode.UNNECESSARY), false);
    }
    if (requestedMinutes == null) {
      throw invalid(HOURS_REQUIRED);
    }
    int minutes = requestedMinutes;
    if (minutes < SlotFinder.STEP_MINUTES
        || minutes % SlotFinder.STEP_MINUTES != 0
        || minutes > AvailabilityService.MAX_MINUTES) {
      throw invalid(STEPS);
    }
    if (minutes < offering.minimumDurationMinutes()) {
      throw invalid(tooShort(offering.minimumDurationMinutes()));
    }
    var price =
        offering
            .price()
            .multiply(BigDecimal.valueOf(minutes))
            .divide(BigDecimal.valueOf(60), 2, RoundingMode.HALF_UP);
    return new Quote(minutes, price, true);
  }

  private static ApiException invalid(String message) {
    return new ApiException(
        HttpStatus.BAD_REQUEST, "Request validation failed", Map.of("durationMinutes", message));
  }

  /** 30 -> "30 minutes", 60 -> "1 hour", 90 -> "1.5 hours". */
  private static String describe(int minutes) {
    if (minutes < 60) {
      return minutes + " minutes";
    }
    if (minutes == 60) {
      return "1 hour";
    }
    return (minutes % 60 == 0 ? Integer.toString(minutes / 60) : (minutes / 60) + ".5") + " hours";
  }
}
