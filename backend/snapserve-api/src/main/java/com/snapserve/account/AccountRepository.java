package com.snapserve.account;

import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface AccountRepository extends JpaRepository<Account, UUID> {

  /** Matches the {@code lower(email)} unique index, so lookups are case-insensitive and indexed. */
  @Query("select a from Account a where lower(a.email) = lower(:email)")
  Optional<Account> findByEmail(@Param("email") String email);

  boolean existsByRole(AccountRole role);

  long countByRole(AccountRole role);
}
