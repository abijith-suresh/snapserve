package com.snapserve.notification;

import java.time.Instant;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

interface NotificationRepository extends JpaRepository<Notification, UUID> {

  Page<Notification> findByRecipientId(UUID recipientId, Pageable pageable);

  long countByRecipientIdAndReadAtIsNull(UUID recipientId);

  boolean existsByIdAndRecipientId(UUID id, UUID recipientId);

  @Modifying
  @Query(
      "UPDATE Notification n SET n.readAt = :now"
          + " WHERE n.id = :id AND n.recipientId = :recipientId AND n.readAt IS NULL")
  int markRead(UUID id, UUID recipientId, Instant now);

  @Modifying
  @Query(
      "UPDATE Notification n SET n.readAt = :now"
          + " WHERE n.recipientId = :recipientId AND n.readAt IS NULL")
  int markAllRead(UUID recipientId, Instant now);
}
