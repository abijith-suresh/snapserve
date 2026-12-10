package com.snapserve.account;

import jakarta.persistence.LockModeType;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface AccountRepository extends JpaRepository<Account, UUID> {

  /** Matches the {@code lower(email)} unique index, so lookups are case-insensitive and indexed. */
  @Query("select a from Account a where lower(a.email) = lower(:email)")
  Optional<Account> findByEmail(@Param("email") String email);

  /** Loads the account under a row lock, so two photo changes for it run one after the other. */
  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select a from Account a where a.id = :id")
  Optional<Account> findByIdForUpdate(@Param("id") UUID id);

  boolean existsByRole(AccountRole role);
}
