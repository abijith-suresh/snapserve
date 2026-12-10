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
   * Whether customers may see the pro: onboarding is finished, at least one offering is active, and
   * the account isn't suspended. Search (#24) filters on the same rule.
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
        && hasActiveOffering
        && accounts.find(profile.getId()).map(standing -> !standing.suspended()).orElse(false);
  }

  boolean hasActiveOffering(UUID providerId) {
    return offerings.existsByProviderIdAndActiveTrue(providerId);
  }
}
