package com.snapserve.provider;

import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface WorkingHoursRepository extends JpaRepository<WorkingHours, UUID> {

  @Query(
      "select w from WorkingHours w where w.providerId = :providerId"
          + " order by w.dayOfWeek asc, w.startTime asc")
  List<WorkingHours> findForProvider(@Param("providerId") UUID providerId);

  boolean existsByProviderId(UUID providerId);

  /** A bulk delete runs at once, so replacing a week never trips the unique key mid-flush. */
  @Modifying(flushAutomatically = true, clearAutomatically = true)
  @Query("delete from WorkingHours w where w.providerId = :providerId")
  void deleteForProvider(@Param("providerId") UUID providerId);
}
