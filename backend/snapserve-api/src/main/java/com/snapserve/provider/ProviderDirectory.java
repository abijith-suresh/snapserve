package com.snapserve.provider;

import com.snapserve.account.AccountService;
import com.snapserve.catalog.CatalogService;
import com.snapserve.catalog.CategorySummary;
import com.snapserve.catalog.CitySummary;
import com.snapserve.review.ReviewService;
import com.snapserve.review.ReviewService.RatingSummary;
import com.snapserve.shared.Paging;
import com.snapserve.shared.exception.ApiException;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * What customers see of pros: search, and a pro's public profile. Only publicly visible pros are
 * ever returned (see {@link ProviderProfileService#isPubliclyVisible(UUID)}).
 *
 * <p>Search is one read-only SQL query rather than a walk through each module's services: it
 * filters, sorts and pages on the pro's name and suspension (account), offerings and cities
 * (provider) and ratings (reviews) together, which can only be done efficiently in the database. It
 * writes nothing. Category and city slugs are resolved through the catalog first, so the query only
 * ever compares ids.
 *
 * <p>Keyword matching is a case-insensitive substring match ({@code ILIKE}) on the pro's name,
 * headline and active offering titles; every word must match one of them. The schema deliberately
 * installs no extensions, which rules out {@code pg_trgm}, and full-text search would lose the
 * partial words ("plumb", "elec") people type into a marketplace search box. The candidate set is
 * bounded by the number of listed pros, so matching those few rows is cheap.
 *
 * <p>The baseline's indexes serve the rest, so discovery adds no migration: {@code
 * provider_cities_city_idx} for the city filter, {@code provider_cities_pkey} for each pro's
 * cities, {@code service_offerings_category_active_idx} for the category filter and the cheapest
 * offering within it, {@code service_offerings_provider_title_key} (led by {@code provider_id}) for
 * each pro's active offerings, {@code reviews_provider_visible_idx} for ratings and {@code
 * working_hours_start_key} (also led by {@code provider_id}) for whether a pro is bookable.
 */
@Service
public class ProviderDirectory {

  public static final int MAX_QUERY_LENGTH = 100;
  static final int MAX_TERMS = 6;

  /** Bayesian prior for {@link ProviderSort#RECOMMENDED}: as if every pro had 3 reviews of 4. */
  private static final String PRIOR_MEAN = "4.0";

  private static final String PRIOR_WEIGHT = "3";

  /**
   * What the cheapest job costs, for an offering aliased {@code o}: the fixed price, or for hourly
   * work the rate times the shortest booking. Search shows and sorts on this, so a low hourly rate
   * with a long minimum doesn't undercut a cheaper fixed job.
   */
  static final String JOB_PRICE_SQL =
      "CASE WHEN o.pricing_type = 'HOURLY'"
          + " THEN round(o.price * o.minimum_duration_minutes / 60.0, 2) ELSE o.price END";

  static final String UNKNOWN_CATEGORY = "Choose one of the listed services";
  static final String UNKNOWN_CITY = "Choose one of the listed cities";
  static final String QUERY_TOO_LONG = "Use at most " + MAX_QUERY_LENGTH + " characters";

  private final JdbcClient jdbc;
  private final CatalogService catalog;
  private final ProviderProfileService visibility;
  private final ProviderProfileRepository profiles;
  private final ServiceOfferingRepository offerings;
  private final AccountService accounts;
  private final WorkingHoursService workingHours;
  private final ReviewService reviews;

  ProviderDirectory(
      JdbcClient jdbc,
      CatalogService catalog,
      ProviderProfileService visibility,
      ProviderProfileRepository profiles,
      ServiceOfferingRepository offerings,
      AccountService accounts,
      WorkingHoursService workingHours,
      ReviewService reviews) {
    this.jdbc = jdbc;
    this.catalog = catalog;
    this.visibility = visibility;
    this.profiles = profiles;
    this.offerings = offerings;
    this.accounts = accounts;
    this.workingHours = workingHours;
    this.reviews = reviews;
  }

  /**
   * One page of listed pros matching every given filter.
   *
   * @throws ApiException 400 with a field error on {@code category}, {@code city} or {@code q} when
   *     a slug isn't listed or the keywords are too long
   */
  @Transactional(readOnly = true)
  public Paging.Page<ProviderCard> search(SearchCriteria criteria, Paging paging) {
    var filter = resolve(criteria);
    var where = new StringBuilder();
    var params = new HashMap<String, Object>();
    filter.appendTo(where, params);

    long total =
        jdbc.sql(
                "SELECT count(*) FROM provider_profiles p JOIN accounts a ON a.id = p.account_id"
                    + where)
            .params(params)
            .query(Long.class)
            .single();
    if (total == 0 || paging.offset() >= total) {
      return paging.page(List.of(), total);
    }

    params.put("limit", paging.size());
    params.put("offset", paging.offset());
    var rows =
        jdbc.sql(
                """
                SELECT p.account_id, a.display_name, a.photo_media_id, p.headline,
                       p.years_experience, p.verified_at IS NOT NULL AS verified,
                       cheapest.job_price, cheapest.price, cheapest.pricing_type,
                       cheapest.currency, cheapest.minutes,
                       rating.review_count, rating.average_rating,
                       EXISTS (SELECT 1 FROM working_hours wh
                               WHERE wh.provider_id = p.account_id) AS bookable,
                       ARRAY(SELECT pc.city_id FROM provider_cities pc
                             WHERE pc.provider_id = p.account_id) AS city_ids,
                       ARRAY(SELECT DISTINCT oc.category_id FROM service_offerings oc
                             WHERE oc.provider_id = p.account_id AND oc.active) AS category_ids
                FROM provider_profiles p
                JOIN accounts a ON a.id = p.account_id
                CROSS JOIN LATERAL (
                    SELECT o.price, o.pricing_type, o.currency,
                           coalesce(o.duration_minutes, o.minimum_duration_minutes) AS minutes,
                """
                    + JOB_PRICE_SQL
                    + """
                         AS job_price
                        FROM service_offerings o
                        WHERE o.provider_id = p.account_id AND o.active
                    """
                    + (filter.categoryId() == null ? "" : " AND o.category_id = :categoryId\n")
                    + """
                        ORDER BY job_price, o.id
                        LIMIT 1
                    ) cheapest
                    CROSS JOIN LATERAL (
                        SELECT count(*) AS review_count, sum(r.rating) AS rating_sum,
                               round(avg(r.rating), 2) AS average_rating
                        FROM (\
                    """
                    + ReviewService.VISIBLE_RATINGS_SQL
                    + """
                    ) r
                        WHERE r.provider_id = p.account_id
                    ) rating
                    """
                    + where
                    + orderBy(criteria.sort())
                    + "\nLIMIT :limit OFFSET :offset")
            .params(params)
            .query(ProviderDirectory::row)
            .list();
    return paging.page(cards(rows), total);
  }

  /**
   * A listed pro's public profile; empty when there is no such pro or they aren't publicly visible,
   * so a hidden pro is indistinguishable from a missing one.
   */
  @Transactional(readOnly = true)
  public Optional<PublicProfile> profile(UUID providerId) {
    if (!visibility.isPubliclyVisible(providerId)) {
      return Optional.empty();
    }
    var profile = profiles.findById(providerId).orElseThrow();
    var contact = accounts.contact(providerId).orElseThrow();
    var active = offerings.findActiveForProvider(providerId);
    var categories = catalog.categories(active.stream().map(o -> o.state().categoryId()).toList());
    return Optional.of(
        new PublicProfile(
            providerId,
            contact.displayName(),
            contact.photoMediaId(),
            profile.headline(),
            profile.bio(),
            profile.yearsExperience(),
            profile.isVerified(),
            profile.createdAt(),
            catalog.cities(profile.cityIds()),
            active.stream().map(o -> offering(o, categories.get(o.state().categoryId()))).toList(),
            reviews.ratingSummary(providerId),
            workingHours.hasWorkingHours(providerId),
            workingHours.zone()));
  }

  private Filter resolve(SearchCriteria criteria) {
    Map<String, String> errors = new LinkedHashMap<>();
    UUID categoryId = null;
    if (notBlank(criteria.category())) {
      categoryId =
          catalog
              .activeCategoryBySlug(criteria.category().strip())
              .map(CategorySummary::id)
              .orElse(null);
      if (categoryId == null) {
        errors.put("category", UNKNOWN_CATEGORY);
      }
    }
    UUID cityId = null;
    if (notBlank(criteria.city())) {
      cityId = catalog.activeCityBySlug(criteria.city().strip()).map(CitySummary::id).orElse(null);
      if (cityId == null) {
        errors.put("city", UNKNOWN_CITY);
      }
    }
    var query = criteria.query() == null ? "" : criteria.query().strip();
    if (query.length() > MAX_QUERY_LENGTH) {
      errors.put("q", QUERY_TOO_LONG);
    }
    if (!errors.isEmpty()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Request validation failed", errors);
    }
    var terms =
        Arrays.stream(query.split("\\s+"))
            .filter(term -> !term.isEmpty())
            .map(term -> term.toLowerCase(Locale.ROOT))
            .distinct()
            .limit(MAX_TERMS)
            .toList();
    return new Filter(categoryId, cityId, terms);
  }

  private static String orderBy(ProviderSort sort) {
    var tieBreak = "a.display_name, p.account_id";
    return "\nORDER BY "
        + switch (sort == null ? ProviderSort.RECOMMENDED : sort) {
          case RECOMMENDED ->
              "bookable DESC, (p.verified_at IS NOT NULL) DESC, (coalesce(rating.rating_sum, 0) + "
                  + PRIOR_MEAN
                  + " * "
                  + PRIOR_WEIGHT
                  + ") / (rating.review_count + "
                  + PRIOR_WEIGHT
                  + ") DESC, rating.review_count DESC, "
                  + tieBreak;
          case RATING ->
              "rating.average_rating DESC NULLS LAST, rating.review_count DESC, " + tieBreak;
          case REVIEWS ->
              "rating.review_count DESC, rating.average_rating DESC NULLS LAST, " + tieBreak;
          case PRICE_LOW -> "cheapest.job_price ASC, " + tieBreak;
          case PRICE_HIGH -> "cheapest.job_price DESC, " + tieBreak;
        };
  }

  /** Resolves every row's city and category ids with one catalog call each. */
  private List<ProviderCard> cards(List<Row> rows) {
    var cityIds = new HashSet<UUID>();
    var categoryIds = new HashSet<UUID>();
    rows.forEach(row -> {
      cityIds.addAll(row.cityIds());
      categoryIds.addAll(row.categoryIds());
    });
    var cities = catalog.cities(cityIds);
    var categories = catalog.categoriesInOrder(categoryIds);
    var out = new ArrayList<ProviderCard>(rows.size());
    for (var row : rows) {
      out.add(
          new ProviderCard(
              row.id(),
              row.displayName(),
              row.photoMediaId(),
              row.headline(),
              row.yearsExperience(),
              row.verified(),
              cities.stream().filter(c -> row.cityIds().contains(c.id())).toList(),
              categories.stream().filter(c -> row.categoryIds().contains(c.id())).toList(),
              row.startingPrice(),
              new Rating(row.averageRating(), row.reviewCount()),
              row.bookable()));
    }
    return out;
  }

  private static Row row(ResultSet rs, int rowNum) throws SQLException {
    var years = rs.getInt("years_experience");
    Integer yearsExperience = rs.wasNull() ? null : years;
    return new Row(
        rs.getObject("account_id", UUID.class),
        rs.getString("display_name"),
        rs.getObject("photo_media_id", UUID.class),
        rs.getString("headline"),
        yearsExperience,
        rs.getBoolean("verified"),
        startingPrice(rs),
        rs.getBigDecimal("average_rating"),
        rs.getLong("review_count"),
        uuids(rs, "city_ids"),
        uuids(rs, "category_ids"),
        rs.getBoolean("bookable"));
  }

  private static StartingPrice startingPrice(ResultSet rs) throws SQLException {
    var type = PricingType.valueOf(rs.getString("pricing_type"));
    return new StartingPrice(
        rs.getBigDecimal("job_price"),
        rs.getString("currency"),
        type,
        type == PricingType.HOURLY ? rs.getBigDecimal("price") : null,
        rs.getInt("minutes"));
  }

  private static Set<UUID> uuids(ResultSet rs, String column) throws SQLException {
    var array = rs.getArray(column);
    if (array == null) {
      return Set.of();
    }
    return Arrays.stream((Object[]) array.getArray())
        .map(UUID.class::cast)
        .collect(Collectors.toUnmodifiableSet());
  }

  private static PublicOffering offering(ServiceOffering offering, CategorySummary category) {
    var state = offering.state();
    return new PublicOffering(
        offering.id(),
        category,
        state.title(),
        state.description(),
        state.pricingType(),
        state.price(),
        offering.currency(),
        state.durationMinutes(),
        state.minimumDurationMinutes());
  }

  private static boolean notBlank(String value) {
    return value != null && !value.isBlank();
  }

  /** Escapes LIKE wildcards so a typed {@code %} or {@code _} matches itself. */
  static String containsPattern(String term) {
    return "%" + term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_") + "%";
  }

  /** The resolved filters, and the WHERE clause they make. */
  private record Filter(UUID categoryId, UUID cityId, List<String> terms) {

    void appendTo(StringBuilder where, Map<String, Object> params) {
      where.append("\nWHERE ").append(ProviderProfileService.VISIBLE_SQL);
      if (cityId != null) {
        where.append(
            "\nAND EXISTS (SELECT 1 FROM provider_cities fc"
                + " WHERE fc.provider_id = p.account_id AND fc.city_id = :cityId)");
        params.put("cityId", cityId);
      }
      if (categoryId != null) {
        where.append(
            "\nAND EXISTS (SELECT 1 FROM service_offerings fo WHERE fo.provider_id = p.account_id"
                + " AND fo.active AND fo.category_id = :categoryId)");
        params.put("categoryId", categoryId);
      }
      for (int i = 0; i < terms.size(); i++) {
        var name = "term" + i;
        where
            .append("\nAND (a.display_name ILIKE :")
            .append(name)
            .append(" ESCAPE '\\' OR p.headline ILIKE :")
            .append(name)
            .append(" ESCAPE '\\' OR EXISTS (SELECT 1 FROM service_offerings ft")
            .append(" WHERE ft.provider_id = p.account_id AND ft.active AND ft.title ILIKE :")
            .append(name)
            .append(" ESCAPE '\\'))");
        params.put(name, containsPattern(terms.get(i)));
      }
    }
  }

  private record Row(
      UUID id,
      String displayName,
      UUID photoMediaId,
      String headline,
      Integer yearsExperience,
      boolean verified,
      StartingPrice startingPrice,
      BigDecimal averageRating,
      long reviewCount,
      Set<UUID> cityIds,
      Set<UUID> categoryIds,
      boolean bookable) {}

  /**
   * What to search for. Blank values mean "any".
   *
   * @param category a category slug
   * @param city a city slug
   * @param query keywords, matched against the pro's name, headline and service titles
   */
  public record SearchCriteria(String category, String city, String query, ProviderSort sort) {}

  /** A pro as a search result. */
  public record ProviderCard(
      UUID id,
      String displayName,
      UUID photoMediaId,
      String headline,
      Integer yearsExperience,
      boolean verified,
      List<CitySummary> cities,
      List<CategorySummary> categories,
      StartingPrice startingPrice,
      Rating rating,
      boolean bookable) {}

  /**
   * The pro's cheapest job (within the searched category, if any): {@code amount} is the fixed
   * price, or for hourly work the rate times the shortest booking ({@code rate} for {@code
   * minutes}). For a fixed job, {@code minutes} is how long it takes and {@code rate} is null.
   */
  public record StartingPrice(
      BigDecimal amount, String currency, PricingType pricingType, BigDecimal rate, int minutes) {}

  /** Average of visible reviews (null with none) and how many there are. */
  public record Rating(BigDecimal average, long count) {}

  /** A pro's public page. */
  public record PublicProfile(
      UUID id,
      String displayName,
      UUID photoMediaId,
      String headline,
      String bio,
      Integer yearsExperience,
      boolean verified,
      Instant memberSince,
      List<CitySummary> cities,
      List<PublicOffering> offerings,
      RatingSummary rating,
      boolean bookable,
      ZoneId timeZone) {}

  /** An active offering as customers see it. */
  public record PublicOffering(
      UUID id,
      CategorySummary category,
      String title,
      String description,
      PricingType pricingType,
      BigDecimal price,
      String currency,
      Integer durationMinutes,
      Integer minimumDurationMinutes) {}
}
