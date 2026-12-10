package com.snapserve.account;

import java.time.Instant;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface RefreshTokenFamilyRepository extends JpaRepository<RefreshTokenFamily, UUID> {

  /** Ends every live session of the account in one statement. */
  @Modifying(clearAutomatically = true, flushAutomatically = true)
  @Query(
      """
      update RefreshTokenFamily f
         set f.revokedAt = :at, f.revokedReason = :reason
       where f.accountId = :accountId and f.revokedAt is null
      """)
  int revokeAllLive(
      @Param("accountId") UUID accountId,
      @Param("at") Instant at,
      @Param("reason") RefreshTokenFamily.RevocationReason reason);
}
