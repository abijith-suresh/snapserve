package com.snapserve.provider;

import com.snapserve.account.AccountRegistered;
import com.snapserve.account.AccountRole;
import com.snapserve.account.AccountService;
import java.util.UUID;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** The provider module's entry point for other modules. */
@Service
public class ProviderProfileService {

  private final ProviderProfileRepository profiles;
  private final ServiceOfferingRepository offerings;
  private final AccountService accounts;

  ProviderProfileService(
      ProviderProfileRepository profiles,
      ServiceOfferingRepository offerings,
      AccountService accounts) {
    this.profiles = profiles;
    this.offerings = offerings;
    this.accounts = accounts;
  }

  /**
   * Every new PROVIDER account gets an empty profile. A plain (not after-commit) listener runs in
   * the sign-up transaction, so if this fails the account is not created either.
   */
  @EventListener
  @Transactional
  public void onAccountRegistered(AccountRegistered event) {
    if (event.role() == AccountRole.PROVIDER) {
      profiles.save(new ProviderProfile(event.accountId()));
    }
  }

  /**
   * {@link #isPubliclyVisible(UUID)} as a SQL condition, for queries that list many pros at once
   * and must filter and page in the database. {@code p} is the {@code provider_profiles} row and
   * {@code a} the pro's {@code accounts} row. Keep the two in step: ProviderSearchIntegrationTest
   * checks that search returns exactly the pros this service calls visible.
   */
  static final String VISIBLE_SQL =
      """
      p.onboarding_completed_at IS NOT NULL
      AND p.approved_at IS NOT NULL
      AND a.suspended_at IS NULL
      AND EXISTS (SELECT 1 FROM service_offerings live
                  WHERE live.provider_id = p.account_id AND live.active)\
      """;

  /**
   * Whether customers may see and book the pro: onboarding is finished, an admin has approved them,
   * at least one offering is active, and the account isn't suspended. This is the only statement of
   * the rule; search filters on the same one, as {@link #VISIBLE_SQL}.
   */
  @Transactional(readOnly = true)
  public boolean isPubliclyVisible(UUID providerId) {
    return profiles
        .findById(providerId)
        .map(profile -> isPubliclyVisible(profile, hasActiveOffering(providerId)))
        .orElse(false);
  }

  /** The rule itself, for callers that already hold the profile and the offering check. */
  boolean isPubliclyVisible(ProviderProfile profile, boolean hasActiveOffering) {
    return profile.isOnboardingComplete()
        && profile.isApproved()
        && hasActiveOffering
        && accounts.find(profile.getId()).map(standing -> !standing.suspended()).orElse(false);
  }

  boolean hasActiveOffering(UUID providerId) {
    return offerings.existsByProviderIdAndActiveTrue(providerId);
  }
}
