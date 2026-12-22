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

  /**
   * {@link #findByEmail} under a row lock, for checking a password: a reset or password change of
   * the account cannot slip in between reading the hash and acting on it.
   */
  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select a from Account a where lower(a.email) = lower(:email)")
  Optional<Account> findByEmailForUpdate(@Param("email") String email);

  /**
   * Loads the account under a row lock, so changes that depend on what it holds (photo, password)
   * run one after the other. Take it before the first read of the account in the transaction: a
   * lock on an already loaded entity does not refresh it.
   */
  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select a from Account a where a.id = :id")
  Optional<Account> findByIdForUpdate(@Param("id") UUID id);

  boolean existsByRole(AccountRole role);
}
