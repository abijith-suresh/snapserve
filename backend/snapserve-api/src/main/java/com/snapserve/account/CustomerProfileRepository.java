package com.snapserve.account;

import jakarta.persistence.LockModeType;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface CustomerProfileRepository extends JpaRepository<CustomerProfile, UUID> {

  /** Locks the customer's row until the transaction ends, so their booking requests queue up. */
  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select c from CustomerProfile c where c.accountId = :id")
  Optional<CustomerProfile> findByIdForUpdate(@Param("id") UUID id);
}
