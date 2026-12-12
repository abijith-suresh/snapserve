package com.snapserve.booking;

import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface BookingRepository extends JpaRepository<Booking, UUID> {

  /** Bookings the account is a party to, as customer or as pro. */
  @Query(
      value =
          "select b from Booking b where b.customerId = :accountId or b.providerId = :accountId",
      countQuery =
          "select count(b) from Booking b"
              + " where b.customerId = :accountId or b.providerId = :accountId")
  Page<Booking> findForParty(@Param("accountId") UUID accountId, Pageable pageable);

  long countByCustomerIdAndStatus(UUID customerId, BookingStatus status);

  long countByCustomerIdAndProviderIdAndStatus(
      UUID customerId, UUID providerId, BookingStatus status);
}
