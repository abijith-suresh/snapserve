package com.snapserve.booking;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.snapserve.catalog.CategorySummary;
import com.snapserve.provider.BookingTermsService.OfferingTerms;
import com.snapserve.provider.PricingType;
import com.snapserve.shared.exception.ApiException;
import java.math.BigDecimal;
import java.util.UUID;
import org.junit.jupiter.api.Test;

class QuoteTest {

  private static final CategorySummary CLEANING =
      new CategorySummary(UUID.randomUUID(), "cleaning", "Cleaning", null, true);

  @Test
  void fixedServicesCostTheirPriceForTheirLength() {
    var quote = Quote.of(fixed("499", 60), null);

    assertThat(quote.durationMinutes()).isEqualTo(60);
    assertThat(quote.price()).isEqualByComparingTo("499.00");
    assertThat(quote.price().scale()).isEqualTo(2);
    assertThat(quote.estimate()).isFalse();
    assertThat(Quote.of(fixed("499", 60), 60).price()).isEqualByComparingTo("499");
  }

  @Test
  void aFixedServiceCannotBeBookedForAnotherLength() {
    assertRejected(() -> Quote.of(fixed("499", 60), 90), Quote.FIXED_LENGTH);
  }

  @Test
  void hourlyWorkIsTheRateTimesTheHoursAsAnEstimate() {
    var quote = Quote.of(hourly("350", 120), 150);

    assertThat(quote.durationMinutes()).isEqualTo(150);
    assertThat(quote.price()).isEqualByComparingTo("875.00");
    assertThat(quote.estimate()).isTrue();
  }

  @Test
  void hourlyPricesRoundToThePaisa() {
    // 333.33 an hour for 90 minutes is 499.995.
    assertThat(Quote.of(hourly("333.33", 30), 90).price()).isEqualByComparingTo("500.00");
    assertThat(Quote.of(hourly("333.33", 30), 30).price()).isEqualByComparingTo("166.67");
  }

  @Test
  void hourlyLengthsMustBeChosenAtLeastTheMinimumInHalfHourSteps() {
    assertRejected(() -> Quote.of(hourly("350", 120), null), Quote.HOURS_REQUIRED);
    assertRejected(
        () -> Quote.of(hourly("350", 120), 90), "Book at least 2 hours for this service");
    assertRejected(
        () -> Quote.of(hourly("350", 90), 60), "Book at least 1.5 hours for this service");
    assertRejected(() -> Quote.of(hourly("350", 60), 75), Quote.STEPS);
    assertRejected(() -> Quote.of(hourly("350", 60), 750), Quote.STEPS);
    // Zero and negative lengths are multiples of 30 too, but never a booking.
    assertRejected(() -> Quote.of(hourly("350", 0), 0), Quote.STEPS);
    assertRejected(() -> Quote.of(hourly("350", 0), -30), Quote.STEPS);
    assertThat(Quote.of(hourly("350", 60), 720).price()).isEqualByComparingTo("4200");
  }

  private static void assertRejected(Runnable call, String message) {
    assertThatThrownBy(call::run)
        .isInstanceOfSatisfying(
            ApiException.class,
            e -> assertThat(e.fieldErrors()).containsEntry("durationMinutes", message));
  }

  private static OfferingTerms fixed(String price, int minutes) {
    return new OfferingTerms(
        UUID.randomUUID(),
        CLEANING,
        "Fix a tap",
        PricingType.FIXED,
        new BigDecimal(price),
        "INR",
        minutes,
        null,
        true);
  }

  private static OfferingTerms hourly(String rate, int minimum) {
    return new OfferingTerms(
        UUID.randomUUID(),
        CLEANING,
        "Deep clean",
        PricingType.HOURLY,
        new BigDecimal(rate),
        "INR",
        null,
        minimum,
        true);
  }
}
