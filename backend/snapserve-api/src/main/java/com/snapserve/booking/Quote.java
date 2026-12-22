package com.snapserve.booking;

import com.snapserve.provider.BookingTermsService.OfferingTerms;
import com.snapserve.provider.PricingType;
import com.snapserve.shared.exception.ApiException;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.Map;
import java.util.Objects;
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

  /**
   * Holds the customer to what their page showed, and nothing else. When the service still has the
   * terms they saw and the price comes to what they saw, the quote stands. Otherwise the pro
   * changed the service in between, and the answer is the revised quote for the customer to agree
   * to: their length where it still fits the service, else the fixed length or the new minimum.
   *
   * @throws ApiException as {@link #of} when the terms are unchanged but the length doesn't fit
   */
  public static Agreement agree(OfferingTerms offering, Integer requestedMinutes, Seen seen) {
    var sameTerms =
        offering.title().equals(seen.title())
            && offering.pricingType() == seen.pricingType()
            && offering.currency().equals(seen.currency())
            && offering.price().compareTo(seen.unitPrice()) == 0
            && Objects.equals(offering.durationMinutes(), seen.durationMinutes())
            && Objects.equals(offering.minimumDurationMinutes(), seen.minimumDurationMinutes());
    if (sameTerms) {
      var quote = of(offering, requestedMinutes);
      if (quote.price().compareTo(seen.price()) == 0) {
        return new Agreement(quote, null);
      }
    }
    return new Agreement(null, revise(offering, requestedMinutes));
  }

  private static Revision revise(OfferingTerms offering, Integer requestedMinutes) {
    Quote quote;
    if (offering.pricingType() == PricingType.FIXED) {
      quote = of(offering, null);
    } else {
      int minimum = offering.minimumDurationMinutes();
      var fits =
          requestedMinutes != null
              && requestedMinutes >= minimum
              && requestedMinutes % SlotFinder.STEP_MINUTES == 0
              && requestedMinutes <= AvailabilityService.MAX_MINUTES;
      quote = of(offering, fits ? requestedMinutes : minimum);
    }
    return new Revision(
        offering.title(),
        offering.pricingType(),
        offering.price(),
        offering.currency(),
        offering.durationMinutes(),
        offering.minimumDurationMinutes(),
        quote.durationMinutes(),
        quote.price(),
        quote.estimate());
  }

  /**
   * The terms a customer's page showed for a service, and the price it showed for their length. The
   * title is part of them: the booking keeps it, so it must be the one the customer read.
   *
   * @param unitPrice the fixed price, or the hourly rate
   * @param durationMinutes the fixed length, for FIXED
   * @param minimumDurationMinutes the shortest booking, for HOURLY
   * @param price what the page said the booking would cost
   */
  public record Seen(
      String title,
      PricingType pricingType,
      String currency,
      BigDecimal unitPrice,
      Integer durationMinutes,
      Integer minimumDurationMinutes,
      BigDecimal price) {}

  /** Either the quote the customer agreed to, or, when the terms changed, the revised one. */
  public record Agreement(Quote quote, Revision revision) {}

  /**
   * A service's terms as they are now, and what the customer's booking would come to under them.
   *
   * @param bookedMinutes the length the revised price is for
   * @param agreedPrice what the booking would cost
   */
  public record Revision(
      String title,
      PricingType pricingType,
      BigDecimal unitPrice,
      String currency,
      Integer durationMinutes,
      Integer minimumDurationMinutes,
      int bookedMinutes,
      BigDecimal agreedPrice,
      boolean estimate) {}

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
