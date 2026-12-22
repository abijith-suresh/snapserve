package com.snapserve.account;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface PasswordResetTokenRepository extends JpaRepository<PasswordResetToken, UUID> {

  @Query("select t.accountId from PasswordResetToken t where t.tokenHash = :hash")
  Optional<UUID> findAccountId(@Param("hash") String hash);

  /**
   * Spends the token. The check and the write are one statement, so of two concurrent uses exactly
   * one updates the row.
   *
   * @return 1 when the token was unused and unexpired, otherwise 0
   */
  @Modifying(flushAutomatically = true)
  @Query(
      """
      update PasswordResetToken t set t.usedAt = :now
       where t.tokenHash = :hash and t.usedAt is null and t.expiresAt > :now
      """)
  int consume(@Param("hash") String hash, @Param("now") Instant now);

  @Modifying(flushAutomatically = true)
  @Query("delete from PasswordResetToken t where t.accountId = :accountId")
  void deleteAllOf(@Param("accountId") UUID accountId);

  @Modifying(flushAutomatically = true)
  @Query("delete from PasswordResetToken t where t.expiresAt <= :now")
  void deleteExpired(@Param("now") Instant now);
}
