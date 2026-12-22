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

  @Test
  void unchangedTermsAtTheShownPriceAreAgreed() {
    var fixed = Quote.agree(fixed("499", 60), null, seen(fixed("499", 60), "499"));
    assertThat(fixed.revision()).isNull();
    assertThat(fixed.quote().price()).isEqualByComparingTo("499");

    var hourly = Quote.agree(hourly("350", 120), 150, seen(hourly("350", 120), "875"));
    assertThat(hourly.revision()).isNull();
    assertThat(hourly.quote().durationMinutes()).isEqualTo(150);
    // Unchanged terms keep the usual length rules.
    assertRejected(
        () -> Quote.agree(hourly("350", 120), 90, seen(hourly("350", 120), "525")),
        "Book at least 2 hours for this service");
  }

  @Test
  void changedTermsComeBackAsARevisedQuote() {
    // Fixed price, fixed length, and pricing type.
    var price = Quote.agree(fixed("800", 60), null, seen(fixed("500", 60), "500")).revision();
    assertThat(price.unitPrice()).isEqualByComparingTo("800");
    assertThat(price.agreedPrice()).isEqualByComparingTo("800");
    assertThat(price.bookedMinutes()).isEqualTo(60);
    assertThat(price.estimate()).isFalse();
    var length = Quote.agree(fixed("500", 90), 60, seen(fixed("500", 60), "500")).revision();
    assertThat(length.durationMinutes()).isEqualTo(90);
    assertThat(length.bookedMinutes()).isEqualTo(90);
    var type = Quote.agree(hourly("500", 60), 60, seen(fixed("500", 60), "500")).revision();
    assertThat(type.pricingType()).isEqualTo(PricingType.HOURLY);
    assertThat(type.estimate()).isTrue();

    // Hourly rate: priced for the chosen length.
    var rate = Quote.agree(hourly("400", 120), 180, seen(hourly("350", 120), "1050")).revision();
    assertThat(rate.bookedMinutes()).isEqualTo(180);
    assertThat(rate.agreedPrice()).isEqualByComparingTo("1200");

    // Hourly minimum above the chosen length: priced for the new minimum.
    var minimum = Quote.agree(hourly("350", 240), 180, seen(hourly("350", 120), "1050")).revision();
    assertThat(minimum.minimumDurationMinutes()).isEqualTo(240);
    assertThat(minimum.bookedMinutes()).isEqualTo(240);
    assertThat(minimum.agreedPrice()).isEqualByComparingTo("1400");

    // The title and currency are part of the terms too.
    var shown = seen(fixed("499", 60), "499");
    var title =
        Quote.agree(
            fixed("499", 60),
            null,
            new Quote.Seen(
                "Fix any tap",
                shown.pricingType(),
                shown.currency(),
                shown.unitPrice(),
                shown.durationMinutes(),
                shown.minimumDurationMinutes(),
                shown.price()));
    assertThat(title.revision().title()).isEqualTo("Fix a tap");
    var currency =
        Quote.agree(
            fixed("499", 60),
            null,
            new Quote.Seen(
                shown.title(),
                shown.pricingType(),
                "USD",
                shown.unitPrice(),
                shown.durationMinutes(),
                shown.minimumDurationMinutes(),
                shown.price()));
    assertThat(currency.revision()).isNotNull();

    // Same terms, but a price that doesn't add up: the right price comes back.
    var wrong = Quote.agree(fixed("499", 60), null, seen(fixed("499", 60), "450")).revision();
    assertThat(wrong.agreedPrice()).isEqualByComparingTo("499");
  }

  private static Quote.Seen seen(OfferingTerms terms, String price) {
    return new Quote.Seen(
        terms.title(),
        terms.pricingType(),
        terms.currency(),
        terms.price(),
        terms.durationMinutes(),
        terms.minimumDurationMinutes(),
        new BigDecimal(price));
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
