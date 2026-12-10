package com.snapserve.account;

import jakarta.persistence.LockModeType;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface RefreshTokenRepository extends JpaRepository<RefreshToken, UUID> {

  /**
   * Loads the token and its family under a row lock, so two concurrent refreshes with the same
   * token serialize: the second sees the first's rotation and is treated as reuse.
   */
  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select t from RefreshToken t join fetch t.family where t.tokenHash = :hash")
  Optional<RefreshToken> findByHashForUpdate(@Param("hash") String hash);
}
