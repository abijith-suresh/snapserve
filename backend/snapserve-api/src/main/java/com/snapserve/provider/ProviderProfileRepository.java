package com.snapserve.provider;

import jakarta.persistence.LockModeType;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface ProviderProfileRepository extends JpaRepository<ProviderProfile, UUID> {

  /** Locks the pro's row until the transaction ends, so a pro's writes to their hours queue up. */
  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select p from ProviderProfile p where p.accountId = :id")
  Optional<ProviderProfile> findByIdForUpdate(@Param("id") UUID id);
}
