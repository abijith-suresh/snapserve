package com.snapserve.provider;

import com.snapserve.account.AccountService;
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
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * The admin's approval of pros, and the counts the console shows. A pro who finishes setting up is
 * under review until an admin approves them or sends them back with a reason; a pro who was sent
 * back can send their profile in again. Approval is never taken away (suspending the account is how
 * a pro is taken off), and an approved pro stays approved whatever they edit.
 *
 * <p>Every change locks the pro's row, the lock a booking takes, so two decisions on one pro run
 * one after the other and the second is judged by what the first left behind. Suspending takes it
 * too, and a suspended pro's state can't be changed.
 *
 * <p>The queue is a read-model query like {@link ProviderDirectory}: it pages pros on the account's
 * name and suspension together with their profile and ratings.
 */
@Service
public class ProviderApprovalService {

  public static final int MAX_REASON_LENGTH = 500;

  static final String NOT_FOUND = "There is no such pro";
  static final String NOT_ONBOARDED = "This pro hasn’t finished setting up yet";
  static final String SENT_BACK_ALREADY =
      "This pro was sent back. They have to send their profile in again first.";
  static final String APPROVED_ALREADY =
      "This pro is already approved. Suspend the account to take them off.";
  static final String NOTHING_TO_SEND = "Your profile isn’t waiting to be sent again";
  static final String NO_SERVICE = "Turn on at least one service first";
  static final String SUSPENDED = "This account is suspended. An admin has to reinstate it first.";

  /**
   * Pros under review: set-up finished, no decision yet, and not suspended (a suspended pro has
   * nothing to be judged for until reinstated).
   */
  private static final String WAITING =
      "p.onboarding_completed_at IS NOT NULL AND p.approved_at IS NULL"
          + " AND p.sent_back_at IS NULL AND a.suspended_at IS NULL";

  private static final String FROM =
      " FROM provider_profiles p JOIN accounts a ON a.id = p.account_id WHERE ";

  private final JdbcClient jdbc;
  private final ProviderProfileRepository profiles;
  private final ServiceOfferingRepository offerings;
  private final CatalogService catalog;
  private final AccountService accounts;
  private final ApplicationEventPublisher events;
  private final Clock clock;

  ProviderApprovalService(
      JdbcClient jdbc,
      ProviderProfileRepository profiles,
      ServiceOfferingRepository offerings,
      CatalogService catalog,
      AccountService accounts,
      ApplicationEventPublisher events,
      Clock clock) {
    this.jdbc = jdbc;
    this.profiles = profiles;
    this.offerings = offerings;
    this.catalog = catalog;
    this.accounts = accounts;
    this.events = events;
    this.clock = clock;
  }

  /** One page of the pros under review, those who joined first at the head. */
  @Transactional(readOnly = true)
  public Paging.Page<Candidate> waiting(Paging paging) {
    long total = waitingCount();
    if (total == 0 || paging.offset() >= total) {
      return paging.page(List.of(), total);
    }
    var rows =
        jdbc.sql(
                """
                SELECT p.account_id, a.display_name, a.photo_media_id, p.headline,
                       p.bio, p.years_experience, p.created_at,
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
                    + WAITING
                    + " ORDER BY p.created_at, p.account_id LIMIT :limit OFFSET :offset")
            .param("limit", paging.size())
            .param("offset", paging.offset())
            .query((rs, n) -> {
              var years = rs.getInt("years_experience");
              Integer experience = rs.wasNull() ? null : years;
              var cityIds =
                  List.of((Object[]) rs.getArray("city_ids").getArray()).stream()
                      .map(UUID.class::cast)
                      .toList();
              return new Row(
                  rs.getObject("account_id", UUID.class),
                  rs.getString("display_name"),
                  rs.getObject("photo_media_id", UUID.class),
                  rs.getString("headline"),
                  rs.getString("bio"),
                  experience,
                  rs.getObject("created_at", OffsetDateTime.class).toInstant(),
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
            .map(row ->
                new Candidate(
                    row.id(),
                    row.displayName(),
                    row.photoMediaId(),
                    row.headline(),
                    row.bio(),
                    row.yearsExperience(),
                    row.joinedAt(),
                    cities.stream().filter(city -> row.cityIds().contains(city.id())).toList(),
                    services.getOrDefault(row.id(), List.of()).stream()
                        .map(offering -> service(offering, categories))
                        .toList(),
                    row.averageRating(),
                    row.reviewCount()))
            .toList();
    return paging.page(items, total);
  }

  /** How many pros are under review. */
  @Transactional(readOnly = true)
  public long waitingCount() {
    return jdbc.sql("SELECT count(*)" + FROM + WAITING).query(Long.class).single();
  }

  /**
   * Lists the pro and records who approved them. Approving an approved pro changes nothing.
   * Publishes {@link ProApproved} the one time it does.
   *
   * @throws ApiException 404 for no such pro; 409 before the pro has finished setting up, or while
   *     they are sent back
   */
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public void approve(UUID providerId, UUID adminId) {
    var status = lockOnboarded(providerId).approvalStatus();
    if (status == ApprovalStatus.APPROVED) {
      return;
    }
    if (status == ApprovalStatus.SENT_BACK) {
      throw conflict(SENT_BACK_ALREADY);
    }
    jdbc.sql(
            "UPDATE provider_profiles SET approved_at = :now, approved_by = :admin,"
                + " updated_at = :now WHERE account_id = :id")
        .param("now", now())
        .param("admin", adminId)
        .param("id", providerId)
        .update();
    events.publishEvent(new ProApproved(providerId));
  }

  /**
   * Takes a pro under review out of the queue until they send their profile in again, telling them
   * why. Publishes {@link ProSentBack}.
   *
   * @throws ApiException 404 for no such pro; 409 unless the pro is under review
   */
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public void sendBack(UUID providerId, UUID adminId, String reason) {
    var status = lockOnboarded(providerId).approvalStatus();
    if (status == ApprovalStatus.APPROVED) {
      throw conflict(APPROVED_ALREADY);
    }
    if (status == ApprovalStatus.SENT_BACK) {
      throw conflict(SENT_BACK_ALREADY);
    }
    var why = reason.strip();
    jdbc.sql(
            "UPDATE provider_profiles SET sent_back_at = :now, sent_back_by = :admin,"
                + " sent_back_reason = :reason, updated_at = :now WHERE account_id = :id")
        .param("now", now())
        .param("admin", adminId)
        .param("reason", why)
        .param("id", providerId)
        .update();
    events.publishEvent(new ProSentBack(providerId, why));
  }

  /**
   * Puts a sent-back pro in the queue again. Doing it while already under review changes nothing.
   *
   * @throws ApiException 404 for no such pro; 409 when the pro is approved or hasn't finished
   *     setting up, or has no active service for an admin to judge
   */
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public void resubmit(UUID providerId) {
    var status = lock(providerId).approvalStatus();
    if (status == ApprovalStatus.UNDER_REVIEW) {
      return;
    }
    if (status != ApprovalStatus.SENT_BACK) {
      throw conflict(NOTHING_TO_SEND);
    }
    if (!offerings.existsByProviderIdAndActiveTrue(providerId)) {
      throw conflict(NO_SERVICE);
    }
    jdbc.sql(
            "UPDATE provider_profiles SET sent_back_at = NULL, sent_back_by = NULL,"
                + " sent_back_reason = NULL, updated_at = :now WHERE account_id = :id")
        .param("now", now())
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

  private ProviderProfile lock(UUID providerId) {
    var profile =
        profiles
            .findByIdForUpdate(providerId)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, NOT_FOUND));
    // Read under the lock: a suspension takes it too, so it is either seen here or waits.
    if (accounts.find(providerId).orElseThrow().suspended()) {
      throw conflict(SUSPENDED);
    }
    return profile;
  }

  private ProviderProfile lockOnboarded(UUID providerId) {
    var profile = lock(providerId);
    if (!profile.isOnboardingComplete()) {
      throw conflict(NOT_ONBOARDED);
    }
    return profile;
  }

  private OffsetDateTime now() {
    return clock.instant().atOffset(ZoneOffset.UTC);
  }

  private static ApiException conflict(String detail) {
    return new ApiException(HttpStatus.CONFLICT, detail);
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
      String headline,
      String bio,
      Integer yearsExperience,
      Instant joinedAt,
      BigDecimal averageRating,
      long reviewCount,
      List<UUID> cityIds) {}

  /** A pro as an admin judges them. */
  public record Candidate(
      UUID id,
      String displayName,
      UUID photoMediaId,
      String headline,
      String bio,
      Integer yearsExperience,
      Instant joinedAt,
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
