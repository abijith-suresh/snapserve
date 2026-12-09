package com.snapserve.provider;

import java.util.UUID;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** The provider module's entry point for other modules. */
@Service
public class ProviderProfileService {

  private final ProviderProfileRepository profiles;

  ProviderProfileService(ProviderProfileRepository profiles) {
    this.profiles = profiles;
  }

  /** Creates the empty profile every new PROVIDER account gets, in the caller's transaction. */
  @Transactional
  public void createEmptyProfile(UUID accountId) {
    profiles.save(new ProviderProfile(accountId));
  }

  @Transactional(readOnly = true)
  public boolean hasProfile(UUID accountId) {
    return profiles.existsById(accountId);
  }
}
