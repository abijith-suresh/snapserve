package com.snapserve.provider;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface ServiceOfferingRepository extends JpaRepository<ServiceOffering, UUID> {

  /** Active ones first, then oldest first, so the list reads in the order the pro built it. */
  @Query(
      "select o from ServiceOffering o where o.providerId = :providerId"
          + " order by o.active desc, o.createdAt asc, o.id asc")
  List<ServiceOffering> findForProvider(@Param("providerId") UUID providerId);

  /** What customers see: active offerings only, in the order the pro built them. */
  @Query(
      "select o from ServiceOffering o where o.providerId = :providerId and o.active = true"
          + " order by o.createdAt asc, o.id asc")
  List<ServiceOffering> findActiveForProvider(@Param("providerId") UUID providerId);

  /** {@link #findActiveForProvider} for many pros at once. */
  @Query(
      "select o from ServiceOffering o where o.providerId in :providerIds and o.active = true"
          + " order by o.createdAt asc, o.id asc")
  List<ServiceOffering> findActiveForProviders(@Param("providerIds") Collection<UUID> providerIds);

  boolean existsByProviderIdAndActiveTrue(UUID providerId);

  /** Matches the {@code (provider_id, lower(title))} unique index. */
  @Query(
      "select count(o) > 0 from ServiceOffering o where o.providerId = :providerId"
          + " and lower(o.title) = lower(:title)")
  boolean titleTaken(@Param("providerId") UUID providerId, @Param("title") String title);

  /** As {@link #titleTaken}, ignoring the offering being edited. */
  @Query(
      "select count(o) > 0 from ServiceOffering o where o.providerId = :providerId"
          + " and lower(o.title) = lower(:title) and o.id <> :exceptId")
  boolean titleTakenByAnother(
      @Param("providerId") UUID providerId,
      @Param("title") String title,
      @Param("exceptId") UUID exceptId);
}
