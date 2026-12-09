package com.snapserve.provider;

import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The provider module's entry point for other modules. It depends on no other module's services, so
 * the account module can call it while creating an account.
 */
@Service
public class ProviderProfileService {

  private final ProviderProfileRepository profiles;
  private final ServiceOfferingRepository offerings;

  ProviderProfileService(ProviderProfileRepository profiles, ServiceOfferingRepository offerings) {
    this.profiles = profiles;
    this.offerings = offerings;
  }

  /** Creates the empty profile every new PROVIDER account gets, in the caller's transaction. */
  @Transactional
  public void createEmptyProfile(UUID accountId) {
    profiles.save(new ProviderProfile(accountId));
  }

  /**
   * Whether the pro's profile may be shown publicly: it needs at least one active offering. Search
   * additionally hides suspended accounts, which is the account module's concern.
   */
  @Transactional(readOnly = true)
  public boolean isPubliclyVisible(UUID providerId) {
    return offerings.existsByProviderIdAndActiveTrue(providerId);
  }
}
