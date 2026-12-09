package com.snapserve;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.snapserve.support.PostgresTestConfig;
import java.sql.SQLException;
import java.util.List;
import java.util.UUID;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

/**
 * Proves the integrity rules the V1 baseline enforces in the database. Each test builds its own
 * rows with fresh ids, so tests stay independent without rolling back.
 */
@SpringBootTest
@ActiveProfiles("test")
@Import(PostgresTestConfig.class)
class SchemaBaselineIntegrationTest {

  private static final String CHECK_VIOLATION = "23514";
  private static final String NOT_NULL_VIOLATION = "23502";
  private static final String FOREIGN_KEY_VIOLATION = "23503";
  private static final String UNIQUE_VIOLATION = "23505";

  private static final UUID PLUMBING = UUID.fromString("10000000-0000-4000-8000-000000000001");

  @Autowired JdbcTemplate jdbc;

  @Test
  void migrationInstallsNoExtensions() {
    assertThat(jdbc.queryForList("SELECT extname FROM pg_extension", String.class))
        .containsExactly("plpgsql");
  }

  @Test
  void accountHasExactlyOneRoleFromTheAllowedSet() {
    assertThatCode(() -> account("ADMIN")).doesNotThrowAnyException();
    assertViolation(CHECK_VIOLATION, () -> account("SUPERUSER"));
    assertViolation(NOT_NULL_VIOLATION, () -> account(null));
  }

  @Test
  void emailIsUniqueIgnoringCase() {
    String email = "dup-" + UUID.randomUUID() + "@example.com";
    insertAccount(email, "CUSTOMER");
    assertViolation(UNIQUE_VIOLATION, () -> insertAccount(email.toUpperCase(), "PROVIDER"));
  }

  @Test
  void profilesOnlyBelongToAccountsOfTheMatchingRole() {
    UUID customerAccount = account("CUSTOMER");
    UUID providerAccount = account("PROVIDER");

    assertViolation(
        FOREIGN_KEY_VIOLATION,
        () ->
            jdbc.update("INSERT INTO provider_profiles (account_id) VALUES (?)", customerAccount));
    assertViolation(
        FOREIGN_KEY_VIOLATION,
        () ->
            jdbc.update("INSERT INTO customer_profiles (account_id) VALUES (?)", providerAccount));
  }

  @Test
  void bookingIsRejectedWhenItsProviderDoesNotOwnTheOffering() {
    UUID customer = customer();
    UUID owner = provider();
    UUID otherProvider = provider();
    UUID offering = fixedOffering(owner);

    assertThatCode(() -> booking(customer, owner, offering)).doesNotThrowAnyException();
    assertViolation(FOREIGN_KEY_VIOLATION, () -> booking(customer, otherProvider, offering));
  }

  @Test
  void bookingCustomerMustBeACustomer() {
    UUID provider = provider();
    UUID offering = fixedOffering(provider);

    assertViolation(FOREIGN_KEY_VIOLATION, () -> booking(provider(), provider, offering));
  }

  @Test
  void bookingStoresARequiredSnapshotOfOfferingPriceAndAddress() {
    List<String> required =
        List.of(
            "offering_title",
            "category_slug",
            "category_name",
            "pricing_type",
            "unit_price",
            "duration_minutes",
            "agreed_price",
            "currency",
            "service_address_line1",
            "service_city",
            "service_postal_code");
    List<String> notNullColumns =
        jdbc.queryForList(
            """
            SELECT column_name FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = 'bookings' AND is_nullable = 'NO'
            """,
            String.class);
    assertThat(notNullColumns).containsAll(required);
    assertThat(
            jdbc.queryForObject(
                """
                SELECT count(*) FROM information_schema.columns
                WHERE table_schema = 'public' AND table_name = 'bookings'
                  AND column_name = 'service_address_line2'
                """,
                Integer.class))
        .isOne();

    UUID customer = customer();
    UUID provider = provider();
    UUID offering = fixedOffering(provider);
    assertViolation(
        NOT_NULL_VIOLATION,
        () ->
            jdbc.update(
                """
                INSERT INTO bookings (customer_id, provider_id, offering_id,
                    scheduled_start, scheduled_end, category_slug, category_name, pricing_type,
                    unit_price, duration_minutes, agreed_price, currency,
                    service_address_line1, service_city, service_postal_code)
                VALUES (?, ?, ?, timestamptz '2030-01-01 10:00Z', timestamptz '2030-01-01 11:00Z',
                    'plumbing', 'Plumbing', 'FIXED', 500, 60, 500, 'INR',
                    '12 MG Road', 'Kochi', '682001')
                """,
                customer,
                provider,
                offering));
  }

  @Test
  void bookingEndMustMatchItsDuration() {
    UUID customer = customer();
    UUID provider = provider();
    UUID offering = fixedOffering(provider);

    assertViolation(
        CHECK_VIOLATION,
        () -> booking(customer, provider, offering, "REQUESTED", "2030-01-01 12:00Z"));
  }

  @Test
  void cancelledBookingRecordsWhoCancelledAndProvidersGiveAReason() {
    UUID customer = customer();
    UUID provider = provider();
    UUID offering = fixedOffering(provider);
    UUID booking = booking(customer, provider, offering, "CONFIRMED", "2030-01-01 11:00Z");

    assertViolation(
        CHECK_VIOLATION,
        () -> jdbc.update("UPDATE bookings SET status = 'CANCELLED' WHERE id = ?", booking));
    assertViolation(
        CHECK_VIOLATION,
        () ->
            jdbc.update(
                """
                UPDATE bookings SET status = 'CANCELLED', cancelled_at = now(),
                    cancelled_by = 'PROVIDER'
                WHERE id = ?
                """,
                booking));
    assertThatCode(() ->
            jdbc.update(
                """
                UPDATE bookings SET status = 'CANCELLED', cancelled_at = now(),
                    cancelled_by = 'PROVIDER', cancellation_reason = 'Unwell'
                WHERE id = ?
                """,
                booking))
        .doesNotThrowAnyException();
  }

  @Test
  void reviewMustMatchItsBookingsCustomerAndProvider() {
    UUID customer = customer();
    UUID provider = provider();
    UUID booking = booking(customer, provider, fixedOffering(provider));

    assertViolation(FOREIGN_KEY_VIOLATION, () -> review(booking, customer(), provider));
    assertViolation(FOREIGN_KEY_VIOLATION, () -> review(booking, customer, provider()));
    assertThatCode(() -> review(booking, customer, provider)).doesNotThrowAnyException();
  }

  @Test
  void bookingHasAtMostOneReview() {
    UUID customer = customer();
    UUID provider = provider();
    UUID booking = booking(customer, provider, fixedOffering(provider));
    review(booking, customer, provider);

    assertViolation(UNIQUE_VIOLATION, () -> review(booking, customer, provider));
  }

  @Test
  void reviewHasAtMostOneReplyFromItsOwnProvider() {
    UUID customer = customer();
    UUID provider = provider();
    UUID review = review(booking(customer, provider, fixedOffering(provider)), customer, provider);

    assertViolation(FOREIGN_KEY_VIOLATION, () -> reply(review, provider()));
    reply(review, provider);
    assertViolation(UNIQUE_VIOLATION, () -> reply(review, provider));
  }

  @Test
  void reviewRatingIsOneToFive() {
    UUID customer = customer();
    UUID provider = provider();
    UUID booking = booking(customer, provider, fixedOffering(provider));

    assertViolation(
        CHECK_VIOLATION,
        () ->
            jdbc.update(
                "INSERT INTO reviews (booking_id, customer_id, provider_id, rating) VALUES (?, ?, ?, 6)",
                booking,
                customer,
                provider));
  }

  @Test
  void offeringDurationMatchesItsPricingTypeInThirtyMinuteSteps() {
    UUID provider = provider();

    assertThatCode(() -> offering(provider, "FIXED", 90, null, "INR")).doesNotThrowAnyException();
    assertThatCode(() -> offering(provider, "HOURLY", null, 120, "INR")).doesNotThrowAnyException();
    assertViolation(CHECK_VIOLATION, () -> offering(provider, "FIXED", null, null, "INR"));
    assertViolation(CHECK_VIOLATION, () -> offering(provider, "HOURLY", null, null, "INR"));
    assertViolation(CHECK_VIOLATION, () -> offering(provider, "HOURLY", 60, null, "INR"));
    assertViolation(CHECK_VIOLATION, () -> offering(provider, "FIXED", 45, null, "INR"));
    assertViolation(CHECK_VIOLATION, () -> offering(provider, "HOURLY", null, 50, "INR"));
  }

  @Test
  void offeringTitleIsUniquePerProviderIgnoringCase() {
    UUID provider = provider();
    insertOffering(provider, "Tap repair");

    assertViolation(UNIQUE_VIOLATION, () -> insertOffering(provider, "TAP REPAIR"));
    assertThatCode(() -> insertOffering(provider(), "Tap repair")).doesNotThrowAnyException();
  }

  @Test
  void currencyIsAThreeLetterUppercaseCode() {
    UUID provider = provider();

    assertViolation(CHECK_VIOLATION, () -> offering(provider, "FIXED", 60, null, "inr"));
    assertViolation(CHECK_VIOLATION, () -> offering(provider, "FIXED", 60, null, "IN"));
    assertViolation(CHECK_VIOLATION, () -> offering(provider, "FIXED", 60, null, "IN1"));
    assertThat(
            jdbc.queryForObject(
                "SELECT currency FROM service_offerings WHERE id = ?",
                String.class,
                fixedOffering(provider)))
        .isEqualTo("INR");
  }

  @Test
  void workingHoursAreValidRangesOnThirtyMinuteBoundaries() {
    UUID provider = provider();

    assertThatCode(() -> workingHours(provider, 1, "09:00", "13:00")).doesNotThrowAnyException();
    assertViolation(CHECK_VIOLATION, () -> workingHours(provider, 8, "09:00", "13:00"));
    assertViolation(CHECK_VIOLATION, () -> workingHours(provider, 2, "13:00", "09:00"));
    assertViolation(CHECK_VIOLATION, () -> workingHours(provider, 3, "09:15", "13:00"));
  }

  @Test
  void defaultCategoriesAndCitiesAreSeeded() {
    assertThat(
            jdbc.queryForList(
                "SELECT slug FROM categories WHERE active ORDER BY sort_order", String.class))
        .containsExactly(
            "plumbing",
            "electrical",
            "cleaning",
            "gardening",
            "painting",
            "appliance-repair",
            "carpentry",
            "pest-control");
    assertThat(jdbc.queryForList("SELECT slug FROM cities WHERE active", String.class))
        .contains("bengaluru", "chennai", "delhi", "hyderabad", "kochi", "mumbai", "pune");
    assertThat(
            jdbc.queryForObject(
                "SELECT description FROM categories WHERE slug = 'plumbing'", String.class))
        .isEqualTo("Leaks, taps, drains, fittings");
  }

  @Test
  void indexesSupportSearchAndBookingTimelines() {
    assertThat(
            jdbc.queryForList(
                "SELECT indexname FROM pg_indexes WHERE schemaname = 'public'", String.class))
        .contains(
            "service_offerings_category_active_idx",
            "provider_cities_city_idx",
            "bookings_provider_schedule_idx",
            "bookings_customer_schedule_idx",
            "bookings_requested_start_idx",
            "reviews_provider_visible_idx",
            "notifications_unread_idx");
  }

  // --- fixtures -------------------------------------------------------------------------------

  private UUID account(String role) {
    return insertAccount("user-" + UUID.randomUUID() + "@example.com", role);
  }

  private UUID insertAccount(String email, String role) {
    UUID id = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO accounts (id, email, password_hash, role, display_name) VALUES (?, ?, 'x', ?, 'Test')",
        id,
        email,
        role);
    return id;
  }

  private UUID customer() {
    UUID id = account("CUSTOMER");
    jdbc.update("INSERT INTO customer_profiles (account_id) VALUES (?)", id);
    return id;
  }

  private UUID provider() {
    UUID id = account("PROVIDER");
    jdbc.update("INSERT INTO provider_profiles (account_id) VALUES (?)", id);
    return id;
  }

  private UUID fixedOffering(UUID provider) {
    return offering(provider, "FIXED", 60, null, "INR");
  }

  private UUID offering(
      UUID provider,
      String pricingType,
      Integer durationMinutes,
      Integer minimumDurationMinutes,
      String currency) {
    UUID id = UUID.randomUUID();
    jdbc.update(
        """
        INSERT INTO service_offerings (id, provider_id, category_id, title, pricing_type, price,
            currency, duration_minutes, minimum_duration_minutes)
        VALUES (?, ?, ?, ?, ?, 500, ?, ?, ?)
        """,
        id,
        provider,
        PLUMBING,
        "Offering " + id,
        pricingType,
        currency,
        durationMinutes,
        minimumDurationMinutes);
    return id;
  }

  private void insertOffering(UUID provider, String title) {
    jdbc.update(
        """
        INSERT INTO service_offerings (provider_id, category_id, title, pricing_type, price,
            duration_minutes)
        VALUES (?, ?, ?, 'FIXED', 500, 60)
        """,
        provider,
        PLUMBING,
        title);
  }

  private UUID booking(UUID customer, UUID provider, UUID offering) {
    return booking(customer, provider, offering, "COMPLETED", "2030-01-01 11:00Z");
  }

  /** A one-hour booking starting 2030-01-01 10:00Z with the given status and end. */
  private UUID booking(
      UUID customer, UUID provider, UUID offering, String status, String scheduledEnd) {
    UUID id = UUID.randomUUID();
    jdbc.update(
        """
        INSERT INTO bookings (id, customer_id, provider_id, offering_id, status,
            scheduled_start, scheduled_end, offering_title, category_slug, category_name,
            pricing_type, unit_price, duration_minutes, agreed_price, currency,
            service_address_line1, service_city, service_postal_code,
            confirmed_at, completed_at)
        VALUES (?, ?, ?, ?, ?, timestamptz '2030-01-01 10:00Z', ?::timestamptz,
            'Tap repair', 'plumbing', 'Plumbing', 'FIXED', 500, 60, 500, 'INR',
            '12 MG Road', 'Kochi', '682001',
            CASE WHEN ? IN ('CONFIRMED', 'COMPLETED') THEN now() END,
            CASE WHEN ? = 'COMPLETED' THEN now() END)
        """,
        id,
        customer,
        provider,
        offering,
        status,
        scheduledEnd,
        status,
        status);
    return id;
  }

  private UUID review(UUID booking, UUID customer, UUID provider) {
    UUID id = UUID.randomUUID();
    jdbc.update(
        """
        INSERT INTO reviews (id, booking_id, customer_id, provider_id, rating, comment)
        VALUES (?, ?, ?, ?, 5, 'Great work')
        """,
        id,
        booking,
        customer,
        provider);
    return id;
  }

  private void reply(UUID review, UUID provider) {
    jdbc.update(
        "INSERT INTO review_replies (review_id, provider_id, body) VALUES (?, ?, 'Thank you')",
        review,
        provider);
  }

  private void workingHours(UUID provider, int dayOfWeek, String start, String end) {
    jdbc.update(
        """
        INSERT INTO working_hours (provider_id, day_of_week, start_time, end_time)
        VALUES (?, ?, ?::time, ?::time)
        """,
        provider,
        dayOfWeek,
        start,
        end);
  }

  private static void assertViolation(String sqlState, ThrowingCallable statement) {
    assertThatThrownBy(statement)
        .isInstanceOf(DataIntegrityViolationException.class)
        .satisfies(e -> assertThat(sqlStateOf(e)).isEqualTo(sqlState));
  }

  private static String sqlStateOf(Throwable throwable) {
    for (Throwable t = throwable; t != null; t = t.getCause()) {
      if (t instanceof SQLException sqlException) {
        return sqlException.getSQLState();
      }
    }
    return null;
  }
}
