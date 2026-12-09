package com.snapserve;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.snapserve.support.PostgresTestConfig;
import java.util.List;
import java.util.UUID;
import org.assertj.core.api.ThrowableAssert.ThrowingCallable;
import org.junit.jupiter.api.Test;
import org.postgresql.util.PSQLException;
import org.postgresql.util.ServerErrorMessage;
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
  private static final long FIVE_MIB = 5L * 1024 * 1024;

  @Autowired JdbcTemplate jdbc;

  @Test
  void migrationInstallsNoExtensions() {
    assertThat(jdbc.queryForList("SELECT extname FROM pg_extension", String.class))
        .containsExactly("plpgsql");
  }

  // --- accounts and profiles ------------------------------------------------------------------

  @Test
  void accountHasExactlyOneRoleFromTheAllowedSet() {
    assertThatCode(() -> account("ADMIN")).doesNotThrowAnyException();
    assertViolation(CHECK_VIOLATION, "accounts_role_check", () -> account("SUPERUSER"));
    assertNotNullViolation("role", () -> account(null));
  }

  @Test
  void emailIsUniqueIgnoringCase() {
    String email = "dup-" + UUID.randomUUID() + "@example.com";
    insertAccount(email, "CUSTOMER");

    assertViolation(
        UNIQUE_VIOLATION,
        "accounts_email_lower_key",
        () -> insertAccount(email.toUpperCase(), "PROVIDER"));
  }

  @Test
  void profilesOnlyBelongToAccountsOfTheMatchingRole() {
    UUID customerAccount = account("CUSTOMER");
    UUID providerAccount = account("PROVIDER");

    assertViolation(
        FOREIGN_KEY_VIOLATION,
        "provider_profiles_account_fkey",
        () ->
            jdbc.update("INSERT INTO provider_profiles (account_id) VALUES (?)", customerAccount));
    assertViolation(
        FOREIGN_KEY_VIOLATION,
        "customer_profiles_account_fkey",
        () ->
            jdbc.update("INSERT INTO customer_profiles (account_id) VALUES (?)", providerAccount));
  }

  @Test
  void accountWithAProfileCannotChangeRole() {
    UUID provider = provider();
    UUID customer = customer();

    assertViolation(
        FOREIGN_KEY_VIOLATION,
        "provider_profiles_account_fkey",
        () -> jdbc.update("UPDATE accounts SET role = 'CUSTOMER' WHERE id = ?", provider));
    assertViolation(
        FOREIGN_KEY_VIOLATION,
        "customer_profiles_account_fkey",
        () -> jdbc.update("UPDATE accounts SET role = 'ADMIN' WHERE id = ?", customer));
  }

  // --- media ----------------------------------------------------------------------------------

  @Test
  void accountPhotoMustBeMediaItOwns() {
    UUID owner = account("CUSTOMER");
    UUID other = account("CUSTOMER");
    UUID media = media(owner, 1024);

    assertViolation(
        FOREIGN_KEY_VIOLATION, "accounts_photo_media_fkey", () -> setPhoto(other, media));
    assertThatCode(() -> setPhoto(owner, media)).doesNotThrowAnyException();
  }

  @Test
  void deletingThePhotoMediaClearsOnlyTheAccountsPhoto() {
    UUID owner = account("CUSTOMER");
    UUID media = media(owner, 1024);
    setPhoto(owner, media);

    jdbc.update("DELETE FROM media WHERE id = ?", media);

    assertThat(
            jdbc.queryForObject(
                "SELECT photo_media_id IS NULL FROM accounts WHERE id = ?", Boolean.class, owner))
        .isTrue();
  }

  @Test
  void mediaIsAtMostFiveMebibytes() {
    UUID owner = account("PROVIDER");

    assertThatCode(() -> media(owner, FIVE_MIB)).doesNotThrowAnyException();
    assertViolation(CHECK_VIOLATION, "media_size_check", () -> media(owner, FIVE_MIB + 1));
    assertViolation(CHECK_VIOLATION, "media_size_check", () -> media(owner, 0));
  }

  // --- bookings -------------------------------------------------------------------------------

  @Test
  void bookingIsRejectedWhenItsProviderDoesNotOwnTheOffering() {
    UUID customer = customer();
    UUID owner = provider();
    UUID otherProvider = provider();
    UUID offering = fixedOffering(owner);

    assertThatCode(() -> booking(customer, owner, offering)).doesNotThrowAnyException();
    assertViolation(
        FOREIGN_KEY_VIOLATION,
        "bookings_offering_provider_fkey",
        () -> booking(customer, otherProvider, offering));
  }

  @Test
  void bookingCustomerMustBeACustomer() {
    UUID provider = provider();
    UUID offering = fixedOffering(provider);

    assertViolation(
        FOREIGN_KEY_VIOLATION,
        "bookings_customer_id_fkey",
        () -> booking(provider(), provider, offering));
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
    assertNotNullViolation(
        "offering_title",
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
        "bookings_time_range_check",
        () -> booking(customer, provider, offering, "REQUESTED", "2030-01-01 12:00Z"));
  }

  @Test
  void expiredBookingRecordsWhenItExpired() {
    UUID provider = provider();
    UUID booking = booking(customer(), provider, fixedOffering(provider), "REQUESTED");

    assertViolation(
        CHECK_VIOLATION,
        "bookings_status_timestamps_check",
        () -> jdbc.update("UPDATE bookings SET status = 'EXPIRED' WHERE id = ?", booking));
    assertThatCode(() ->
            jdbc.update(
                "UPDATE bookings SET status = 'EXPIRED', expired_at = now() WHERE id = ?", booking))
        .doesNotThrowAnyException();
  }

  @Test
  void completedBookingMustHaveBeenConfirmed() {
    UUID provider = provider();
    UUID booking = booking(customer(), provider, fixedOffering(provider), "COMPLETED");

    assertViolation(
        CHECK_VIOLATION,
        "bookings_status_timestamps_check",
        () -> jdbc.update("UPDATE bookings SET confirmed_at = NULL WHERE id = ?", booking));
  }

  @Test
  void cancelledBookingRecordsWhoCancelledAndProvidersGiveAReason() {
    UUID provider = provider();
    UUID booking = booking(customer(), provider, fixedOffering(provider), "CONFIRMED");

    assertViolation(
        CHECK_VIOLATION,
        "bookings_cancellation_check",
        () -> jdbc.update("UPDATE bookings SET status = 'CANCELLED' WHERE id = ?", booking));
    assertViolation(
        CHECK_VIOLATION,
        "bookings_provider_cancellation_reason_check",
        () -> providerCancels(booking, null));
    assertViolation(
        CHECK_VIOLATION,
        "bookings_provider_cancellation_reason_check",
        () -> providerCancels(booking, "   "));
    assertThatCode(() -> providerCancels(booking, "Unwell")).doesNotThrowAnyException();
  }

  // --- reviews --------------------------------------------------------------------------------

  @Test
  void reviewMustMatchItsBookingsCustomerAndProvider() {
    UUID customer = customer();
    UUID provider = provider();
    UUID booking = booking(customer, provider, fixedOffering(provider));

    assertViolation(
        FOREIGN_KEY_VIOLATION,
        "reviews_booking_parties_fkey",
        () -> review(booking, customer(), provider, "Great work"));
    assertViolation(
        FOREIGN_KEY_VIOLATION,
        "reviews_booking_parties_fkey",
        () -> review(booking, customer, provider(), "Great work"));
    assertThatCode(() -> review(booking, customer, provider, "Great work"))
        .doesNotThrowAnyException();
  }

  @Test
  void bookingHasAtMostOneReview() {
    UUID customer = customer();
    UUID provider = provider();
    UUID booking = booking(customer, provider, fixedOffering(provider));
    review(booking, customer, provider, "Great work");

    assertViolation(
        UNIQUE_VIOLATION,
        "reviews_booking_key",
        () -> review(booking, customer, provider, "Again"));
  }

  @Test
  void reviewCommentIsOptionalButNotBlank() {
    UUID customer = customer();
    UUID provider = provider();
    UUID booking = booking(customer, provider, fixedOffering(provider));

    assertViolation(
        CHECK_VIOLATION, "reviews_comment_check", () -> review(booking, customer, provider, " "));
    assertThatCode(() -> review(booking, customer, provider, null)).doesNotThrowAnyException();
  }

  @Test
  void reviewRatingIsOneToFive() {
    UUID customer = customer();
    UUID provider = provider();
    UUID booking = booking(customer, provider, fixedOffering(provider));

    assertViolation(
        CHECK_VIOLATION,
        "reviews_rating_check",
        () ->
            jdbc.update(
                "INSERT INTO reviews (booking_id, customer_id, provider_id, rating) VALUES (?, ?, ?, 6)",
                booking,
                customer,
                provider));
  }

  @Test
  void reviewHasAtMostOneNonBlankReplyFromItsOwnProvider() {
    UUID customer = customer();
    UUID provider = provider();
    UUID review =
        review(booking(customer, provider, fixedOffering(provider)), customer, provider, "Good");

    assertViolation(
        FOREIGN_KEY_VIOLATION,
        "review_replies_review_provider_fkey",
        () -> reply(review, provider(), "Thank you"));
    assertViolation(
        CHECK_VIOLATION, "review_replies_body_check", () -> reply(review, provider, "  "));
    reply(review, provider, "Thank you");
    assertViolation(
        UNIQUE_VIOLATION, "review_replies_pkey", () -> reply(review, provider, "Thanks again"));
  }

  // --- offerings and working hours ------------------------------------------------------------

  @Test
  void offeringDurationMatchesItsPricingTypeInThirtyMinuteSteps() {
    UUID provider = provider();

    assertThatCode(() -> offering(provider, "FIXED", 90, null, "INR")).doesNotThrowAnyException();
    assertThatCode(() -> offering(provider, "HOURLY", null, 120, "INR")).doesNotThrowAnyException();
    assertViolation(
        CHECK_VIOLATION,
        "service_offerings_duration_check",
        () -> offering(provider, "FIXED", null, null, "INR"));
    assertViolation(
        CHECK_VIOLATION,
        "service_offerings_duration_check",
        () -> offering(provider, "HOURLY", null, null, "INR"));
    assertViolation(
        CHECK_VIOLATION,
        "service_offerings_duration_check",
        () -> offering(provider, "HOURLY", 60, null, "INR"));
    assertViolation(
        CHECK_VIOLATION,
        "service_offerings_duration_step_check",
        () -> offering(provider, "FIXED", 45, null, "INR"));
    assertViolation(
        CHECK_VIOLATION,
        "service_offerings_minimum_duration_step_check",
        () -> offering(provider, "HOURLY", null, 50, "INR"));
  }

  @Test
  void offeringTitleIsUniquePerProviderIgnoringCase() {
    UUID provider = provider();
    insertOffering(provider, "Tap repair");

    assertViolation(
        UNIQUE_VIOLATION,
        "service_offerings_provider_title_key",
        () -> insertOffering(provider, "TAP REPAIR"));
    assertThatCode(() -> insertOffering(provider(), "Tap repair")).doesNotThrowAnyException();
  }

  @Test
  void currencyIsAThreeLetterUppercaseCode() {
    UUID provider = provider();

    for (String currency : List.of("inr", "IN", "IN1")) {
      assertViolation(
          CHECK_VIOLATION,
          "service_offerings_currency_check",
          () -> offering(provider, "FIXED", 60, null, currency));
    }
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
    assertViolation(
        CHECK_VIOLATION,
        "working_hours_day_check",
        () -> workingHours(provider, 8, "09:00", "13:00"));
    assertViolation(
        CHECK_VIOLATION,
        "working_hours_range_check",
        () -> workingHours(provider, 2, "13:00", "09:00"));
    assertViolation(
        CHECK_VIOLATION,
        "working_hours_boundary_check",
        () -> workingHours(provider, 3, "09:15", "13:00"));
  }

  // --- reference data and indexes -------------------------------------------------------------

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

  private UUID media(UUID owner, long sizeBytes) {
    UUID id = UUID.randomUUID();
    jdbc.update(
        """
        INSERT INTO media (id, owner_account_id, storage_key, content_type, size_bytes)
        VALUES (?, ?, ?, 'image/png', ?)
        """,
        id,
        owner,
        "photos/" + id + ".png",
        sizeBytes);
    return id;
  }

  private void setPhoto(UUID account, UUID media) {
    jdbc.update("UPDATE accounts SET photo_media_id = ? WHERE id = ?", media, account);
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
    return booking(customer, provider, offering, "COMPLETED");
  }

  private UUID booking(UUID customer, UUID provider, UUID offering, String status) {
    return booking(customer, provider, offering, status, "2030-01-01 11:00Z");
  }

  /**
   * A one-hour booking starting 2030-01-01 10:00Z with the given status and end, carrying the
   * status timestamps a CONFIRMED or COMPLETED booking needs.
   */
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

  private void providerCancels(UUID booking, String reason) {
    jdbc.update(
        """
        UPDATE bookings SET status = 'CANCELLED', cancelled_at = now(),
            cancelled_by = 'PROVIDER', cancellation_reason = ?
        WHERE id = ?
        """,
        reason,
        booking);
  }

  private UUID review(UUID booking, UUID customer, UUID provider, String comment) {
    UUID id = UUID.randomUUID();
    jdbc.update(
        """
        INSERT INTO reviews (id, booking_id, customer_id, provider_id, rating, comment)
        VALUES (?, ?, ?, ?, 5, ?)
        """,
        id,
        booking,
        customer,
        provider,
        comment);
    return id;
  }

  private void reply(UUID review, UUID provider, String body) {
    jdbc.update(
        "INSERT INTO review_replies (review_id, provider_id, body) VALUES (?, ?, ?)",
        review,
        provider,
        body);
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

  // --- assertions -----------------------------------------------------------------------------

  /** Asserts the statement fails with the given SQLState on the named constraint. */
  private static void assertViolation(
      String sqlState, String constraint, ThrowingCallable statement) {
    assertThatThrownBy(statement)
        .isInstanceOf(DataIntegrityViolationException.class)
        .satisfies(e -> {
          PSQLException cause = psqlCause(e);
          assertThat(cause.getSQLState()).isEqualTo(sqlState);
          assertThat(serverMessage(cause).getConstraint()).isEqualTo(constraint);
        });
  }

  /** Asserts the statement fails with a NOT NULL violation on the named column. */
  private static void assertNotNullViolation(String column, ThrowingCallable statement) {
    assertThatThrownBy(statement)
        .isInstanceOf(DataIntegrityViolationException.class)
        .satisfies(e -> {
          PSQLException cause = psqlCause(e);
          assertThat(cause.getSQLState()).isEqualTo(NOT_NULL_VIOLATION);
          assertThat(serverMessage(cause).getColumn()).isEqualTo(column);
        });
  }

  private static PSQLException psqlCause(Throwable throwable) {
    for (Throwable t = throwable; t != null; t = t.getCause()) {
      if (t instanceof PSQLException psqlException) {
        return psqlException;
      }
    }
    throw new AssertionError("No PSQLException in cause chain", throwable);
  }

  private static ServerErrorMessage serverMessage(PSQLException exception) {
    assertThat(exception.getServerErrorMessage()).isNotNull();
    return exception.getServerErrorMessage();
  }
}
