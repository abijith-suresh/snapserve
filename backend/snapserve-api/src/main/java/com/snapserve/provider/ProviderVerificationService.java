package com.snapserve.provider;

import com.snapserve.catalog.CatalogService;
import com.snapserve.catalog.CategorySummary;
import com.snapserve.catalog.CitySummary;
import com.snapserve.review.ReviewService;
import com.snapserve.shared.Paging;
import com.snapserve.shared.exception.ApiException;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * What an admin does with pros: the Verified badge and the counts the console shows.
 *
 * <p>The queue is a read-model query like {@link ProviderDirectory}: it pages pros on the account's
 * name and suspension together with their profile and ratings. It writes nothing.
 */
@Service
public class ProviderVerificationService {

  static final String NOT_FOUND = "There is no such pro";
  static final String NOT_ONBOARDED = "This pro hasn’t finished setting up yet";

  /**
   * Pros waiting for the badge: set-up finished, not verified, and not suspended (a suspended pro
   * has nothing to be judged for until reinstated).
   */
  private static final String WAITING =
      "p.onboarding_completed_at IS NOT NULL AND p.verified_at IS NULL AND a.suspended_at IS NULL";

  private static final String VERIFIED = "p.verified_at IS NOT NULL";

  private static final String FROM =
      " FROM provider_profiles p JOIN accounts a ON a.id = p.account_id WHERE ";

  private final JdbcClient jdbc;
  private final ProviderProfileRepository profiles;
  private final ServiceOfferingRepository offerings;
  private final CatalogService catalog;
  private final Clock clock;

  ProviderVerificationService(
      JdbcClient jdbc,
      ProviderProfileRepository profiles,
      ServiceOfferingRepository offerings,
      CatalogService catalog,
      Clock clock) {
    this.jdbc = jdbc;
    this.profiles = profiles;
    this.offerings = offerings;
    this.catalog = catalog;
    this.clock = clock;
  }

  /**
   * One page of pros: those waiting for the badge, oldest first, or those who hold it, most
   * recently verified first.
   */
  @Transactional(readOnly = true)
  public Paging.Page<Candidate> pros(boolean verified, Paging paging) {
    var filter = verified ? VERIFIED : WAITING;
    long total = count(filter);
    if (total == 0 || paging.offset() >= total) {
      return paging.page(List.of(), total);
    }
    var rows =
        jdbc.sql(
                """
                SELECT p.account_id, a.display_name, a.photo_media_id, a.suspended_at, p.headline,
                       p.bio, p.years_experience, p.created_at, p.verified_at,
                       rating.review_count, rating.average_rating,
                       ARRAY(SELECT pc.city_id FROM provider_cities pc
                             WHERE pc.provider_id = p.account_id) AS city_ids
                FROM provider_profiles p
                JOIN accounts a ON a.id = p.account_id
                CROSS JOIN LATERAL (
                    SELECT count(*) AS review_count, round(avg(r.rating), 2) AS average_rating
                    FROM (\
                """
                    + ReviewService.VISIBLE_RATINGS_SQL
                    + """
                        ) r
                        WHERE r.provider_id = p.account_id
                    ) rating
                    WHERE \
                    """
                    + filter
                    + " ORDER BY "
                    + (verified ? "p.verified_at DESC" : "p.created_at")
                    + ", p.account_id LIMIT :limit OFFSET :offset")
            .param("limit", paging.size())
            .param("offset", paging.offset())
            .query((rs, n) -> {
              var years = rs.getInt("years_experience");
              Integer experience = rs.wasNull() ? null : years;
              var suspended = rs.getObject("suspended_at", OffsetDateTime.class) != null;
              var verifiedAt = rs.getObject("verified_at", OffsetDateTime.class);
              var cityIds =
                  List.of((Object[]) rs.getArray("city_ids").getArray()).stream()
                      .map(UUID.class::cast)
                      .toList();
              return new Row(
                  rs.getObject("account_id", UUID.class),
                  rs.getString("display_name"),
                  rs.getObject("photo_media_id", UUID.class),
                  suspended,
                  rs.getString("headline"),
                  rs.getString("bio"),
                  experience,
                  rs.getObject("created_at", OffsetDateTime.class).toInstant(),
                  verifiedAt == null ? null : verifiedAt.toInstant(),
                  rs.getBigDecimal("average_rating"),
                  rs.getLong("review_count"),
                  cityIds);
            })
            .list();
    var services =
        offerings.findActiveForProviders(rows.stream().map(Row::id).toList()).stream()
            .collect(Collectors.groupingBy(ServiceOffering::providerId));
    var categories =
        catalog.categories(
            services.values().stream()
                .flatMap(List::stream)
                .map(offering -> offering.state().categoryId())
                .toList());
    var cities =
        catalog.cities(rows.stream().flatMap(row -> row.cityIds().stream()).distinct().toList());
    var items =
        rows.stream()
            .map(row -> {
              var own = services.getOrDefault(row.id(), List.of());
              return new Candidate(
                  row.id(),
                  row.displayName(),
                  row.photoMediaId(),
                  row.headline(),
                  row.bio(),
                  row.yearsExperience(),
                  row.joinedAt(),
                  row.verifiedAt(),
                  row.suspended(),
                  // The same rule as ProviderProfileService#isPubliclyVisible; all are onboarded.
                  !row.suspended() && !own.isEmpty(),
                  cities.stream().filter(city -> row.cityIds().contains(city.id())).toList(),
                  own.stream().map(offering -> service(offering, categories)).toList(),
                  row.averageRating(),
                  row.reviewCount());
            })
            .toList();
    return paging.page(items, total);
  }

  /** How many pros are waiting for the badge. */
  @Transactional(readOnly = true)
  public long waitingCount() {
    return count(WAITING);
  }

  /**
   * Grants Verified and records who did. A pro who already has it keeps the first grant.
   *
   * @throws ApiException 404 for no such pro; 409 before the pro has finished setting up
   */
  @Transactional
  public void verify(UUID providerId, UUID adminId) {
    var profile = load(providerId);
    if (!profile.isOnboardingComplete()) {
      throw new ApiException(HttpStatus.CONFLICT, NOT_ONBOARDED);
    }
    jdbc.sql(
            "UPDATE provider_profiles SET verified_at = :now, verified_by = :admin,"
                + " updated_at = :now WHERE account_id = :id AND verified_at IS NULL")
        .param("now", clock.instant().atOffset(ZoneOffset.UTC))
        .param("admin", adminId)
        .param("id", providerId)
        .update();
  }

  /**
   * Takes Verified away. Repeating it changes nothing.
   *
   * @throws ApiException 404 for no such pro
   */
  @Transactional
  public void revoke(UUID providerId) {
    load(providerId);
    jdbc.sql(
            "UPDATE provider_profiles SET verified_at = NULL, verified_by = NULL,"
                + " updated_at = :now WHERE account_id = :id AND verified_at IS NOT NULL")
        .param("now", clock.instant().atOffset(ZoneOffset.UTC))
        .param("id", providerId)
        .update();
  }

  /**
   * Locks the pro's row until the caller's transaction ends, the same lock a booking takes. A
   * change that must not overlap a booking being made (suspending the pro) takes it first.
   */
  @Transactional(propagation = Propagation.MANDATORY)
  public void holdBookings(UUID providerId) {
    profiles.findByIdForUpdate(providerId);
  }

  /** Services (paused ones too) per category id, in one query. */
  @Transactional(readOnly = true)
  public Map<UUID, Long> serviceCountsByCategory() {
    return counts("SELECT category_id AS id, count(*) AS n FROM service_offerings GROUP BY 1");
  }

  /** Pros per city id, in one query. */
  @Transactional(readOnly = true)
  public Map<UUID, Long> proCountsByCity() {
    return counts("SELECT city_id AS id, count(*) AS n FROM provider_cities GROUP BY 1");
  }

  private Map<UUID, Long> counts(String sql) {
    return jdbc
        .sql(sql)
        .query((rs, n) -> Map.entry(rs.getObject("id", UUID.class), rs.getLong("n")))
        .list()
        .stream()
        .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
  }

  private long count(String filter) {
    return jdbc.sql("SELECT count(*)" + FROM + filter).query(Long.class).single();
  }

  private ProviderProfile load(UUID providerId) {
    return profiles
        .findById(providerId)
        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, NOT_FOUND));
  }

  private static OfferedService service(
      ServiceOffering offering, Map<UUID, CategorySummary> categories) {
    var state = offering.state();
    return new OfferedService(
        state.title(),
        categories.get(state.categoryId()).name(),
        state.pricingType(),
        state.price(),
        state.durationMinutes(),
        state.minimumDurationMinutes());
  }

  private record Row(
      UUID id,
      String displayName,
      UUID photoMediaId,
      boolean suspended,
      String headline,
      String bio,
      Integer yearsExperience,
      Instant joinedAt,
      Instant verifiedAt,
      BigDecimal averageRating,
      long reviewCount,
      List<UUID> cityIds) {}

  /**
   * A pro as an admin judges them.
   *
   * @param verifiedAt null while they don't hold the badge
   * @param listed whether customers can see their page
   */
  public record Candidate(
      UUID id,
      String displayName,
      UUID photoMediaId,
      String headline,
      String bio,
      Integer yearsExperience,
      Instant joinedAt,
      Instant verifiedAt,
      boolean suspended,
      boolean listed,
      List<CitySummary> cities,
      List<OfferedService> services,
      BigDecimal averageRating,
      long reviewCount) {}

  /** One active service: the price is the fixed price, or the hourly rate. */
  public record OfferedService(
      String title,
      String categoryName,
      PricingType pricingType,
      BigDecimal price,
      Integer durationMinutes,
      Integer minimumDurationMinutes) {}
}
