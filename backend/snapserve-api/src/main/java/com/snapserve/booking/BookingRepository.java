package com.snapserve.booking;

import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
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

  /** The party's bookings in one of the given statuses. */
  @Query(
      value =
          "select b from Booking b where (b.customerId = :accountId or b.providerId = :accountId)"
              + " and b.status = :status",
      countQuery =
          "select count(b) from Booking b"
              + " where (b.customerId = :accountId or b.providerId = :accountId)"
              + " and b.status = :status")
  Page<Booking> findForPartyInStatus(
      @Param("accountId") UUID accountId, @Param("status") BookingStatus status, Pageable pageable);

  /** The party's confirmed bookings that haven't ended yet. */
  @Query(
      value =
          "select b from Booking b where (b.customerId = :accountId or b.providerId = :accountId)"
              + " and b.status = com.snapserve.booking.BookingStatus.CONFIRMED"
              + " and b.scheduledEnd > :now",
      countQuery =
          "select count(b) from Booking b"
              + " where (b.customerId = :accountId or b.providerId = :accountId)"
              + " and b.status = com.snapserve.booking.BookingStatus.CONFIRMED"
              + " and b.scheduledEnd > :now")
  Page<Booking> findUpcomingForParty(
      @Param("accountId") UUID accountId, @Param("now") Instant now, Pageable pageable);

  /**
   * The party's bookings that are over: closed ones, and confirmed ones whose end has passed and
   * that wait for the pro to mark them completed.
   */
  @Query(
      value =
          "select b from Booking b where (b.customerId = :accountId or b.providerId = :accountId)"
              + " and (b.status not in (com.snapserve.booking.BookingStatus.REQUESTED,"
              + " com.snapserve.booking.BookingStatus.CONFIRMED)"
              + " or (b.status = com.snapserve.booking.BookingStatus.CONFIRMED"
              + " and b.scheduledEnd <= :now))",
      countQuery =
          "select count(b) from Booking b"
              + " where (b.customerId = :accountId or b.providerId = :accountId)"
              + " and (b.status not in (com.snapserve.booking.BookingStatus.REQUESTED,"
              + " com.snapserve.booking.BookingStatus.CONFIRMED)"
              + " or (b.status = com.snapserve.booking.BookingStatus.CONFIRMED"
              + " and b.scheduledEnd <= :now))")
  Page<Booking> findPastForParty(
      @Param("accountId") UUID accountId, @Param("now") Instant now, Pageable pageable);

  /** The party's confirmed bookings that have ended but aren't marked completed. */
  @Query(
      value =
          "select b from Booking b where (b.customerId = :accountId or b.providerId = :accountId)"
              + " and b.status = com.snapserve.booking.BookingStatus.CONFIRMED"
              + " and b.scheduledEnd <= :now",
      countQuery =
          "select count(b) from Booking b"
              + " where (b.customerId = :accountId or b.providerId = :accountId)"
              + " and b.status = com.snapserve.booking.BookingStatus.CONFIRMED"
              + " and b.scheduledEnd <= :now")
  Page<Booking> findToCompleteForParty(
      @Param("accountId") UUID accountId, @Param("now") Instant now, Pageable pageable);

  /** How many of the party's bookings are requests, upcoming, or over but not yet completed. */
  @Query(
      "select new com.snapserve.booking.BookingService$Counts("
          + " count(case when b.status = com.snapserve.booking.BookingStatus.REQUESTED"
          + " then 1 end),"
          + " count(case when b.status = com.snapserve.booking.BookingStatus.CONFIRMED"
          + " and b.scheduledEnd > :now then 1 end),"
          + " count(case when b.status = com.snapserve.booking.BookingStatus.CONFIRMED"
          + " and b.scheduledEnd <= :now then 1 end))"
          + " from Booking b where b.customerId = :accountId or b.providerId = :accountId")
  BookingService.Counts countOpenForParty(
      @Param("accountId") UUID accountId, @Param("now") Instant now);

  /**
   * One booking, with its row locked until the transaction ends, so two transitions on it run one
   * after the other and the second sees what the first did.
   */
  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("select b from Booking b where b.id = :id")
  Optional<Booking> findLockedById(@Param("id") UUID id);

  @Query(
      "select b.id from Booking b"
          + " where b.status = com.snapserve.booking.BookingStatus.REQUESTED"
          + " and b.scheduledStart <= :now order by b.scheduledStart")
  List<UUID> findDueToExpire(@Param("now") Instant now);

  /**
   * A request with its row locked, or empty when it isn't a request any more or another transaction
   * holds it (a pro answering right now).
   */
  @Query(
      value =
          "SELECT * FROM bookings WHERE id = :id AND status = 'REQUESTED' FOR UPDATE SKIP LOCKED",
      nativeQuery = true)
  Optional<Booking> lockRequestIfFree(@Param("id") UUID id);

  long countByCustomerIdAndStatus(UUID customerId, BookingStatus status);

  long countByCustomerIdAndProviderIdAndStatus(
      UUID customerId, UUID providerId, BookingStatus status);
}
