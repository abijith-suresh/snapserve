package com.snapserve.admin;

import com.snapserve.account.AccountAdminService;
import com.snapserve.account.AccountAdminService.RoleCount;
import com.snapserve.account.AccountRole;
import com.snapserve.booking.BookingStatsService;
import com.snapserve.booking.BookingStatsService.StatusCount;
import com.snapserve.catalog.CatalogAdminService;
import com.snapserve.catalog.CategorySummary;
import com.snapserve.provider.ProviderVerificationService;
import com.snapserve.review.ReviewModerationService;
import java.util.List;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** The console's front page: a few grouped queries, each from the module that owns the data. */
@Service
public class AdminOverviewService {

  static final int TOP_CATEGORIES = 5;

  private final AccountAdminService accounts;
  private final BookingStatsService bookings;
  private final CatalogAdminService catalog;
  private final ProviderVerificationService pros;
  private final ReviewModerationService reviews;

  AdminOverviewService(
      AccountAdminService accounts,
      BookingStatsService bookings,
      CatalogAdminService catalog,
      ProviderVerificationService pros,
      ReviewModerationService reviews) {
    this.accounts = accounts;
    this.bookings = bookings;
    this.catalog = catalog;
    this.pros = pros;
    this.reviews = reviews;
  }

  @Transactional(readOnly = true)
  public Overview overview() {
    var counted = accounts.countsByRole();
    var roles =
        List.of(AccountRole.values()).stream()
            .map(role ->
                counted.stream()
                    .filter(count -> count.role() == role)
                    .findFirst()
                    .orElse(new RoleCount(role, 0, 0)))
            .toList();
    var categories =
        catalog.categories().stream()
            .collect(Collectors.toMap(CategorySummary::slug, Function.identity()));
    var top =
        bookings.topCategories(TOP_CATEGORIES).stream()
            .map(count -> {
              var category = categories.get(count.slug());
              return new TopCategory(
                  count.slug(), category == null ? count.slug() : category.name(), count.count());
            })
            .toList();
    return new Overview(
        roles, bookings.countsByStatus(), top, pros.waitingCount(), reviews.hiddenCount());
  }

  public record Overview(
      List<RoleCount> accounts,
      List<StatusCount> bookings,
      List<TopCategory> topCategories,
      long prosWaiting,
      long hiddenReviews) {}

  public record TopCategory(String slug, String name, long bookings) {}
}
