package com.snapserve.media;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PostLoad;
import jakarta.persistence.PostPersist;
import jakarta.persistence.PrePersist;
import jakarta.persistence.Table;
import jakarta.persistence.Transient;
import java.time.Instant;
import java.util.UUID;
import org.springframework.data.domain.Persistable;

/** Metadata of one stored file. The id is assigned up front so the storage key can embed it. */
@Entity
@Table(name = "media")
class Media implements Persistable<UUID> {

  @Id private UUID id;

  @Column(name = "owner_account_id", nullable = false, updatable = false)
  private UUID ownerAccountId;

  @Column(name = "storage_key", nullable = false, updatable = false)
  private String storageKey;

  @Column(name = "content_type", nullable = false, updatable = false, length = 100)
  private String contentType;

  @Column(name = "size_bytes", nullable = false, updatable = false)
  private long sizeBytes;

  @Column(name = "created_at", nullable = false, updatable = false)
  private Instant createdAt;

  @Transient private boolean isNew = true;

  protected Media() {}

  Media(UUID id, UUID ownerAccountId, String storageKey, String contentType, long sizeBytes) {
    this.id = id;
    this.ownerAccountId = ownerAccountId;
    this.storageKey = storageKey;
    this.contentType = contentType;
    this.sizeBytes = sizeBytes;
  }

  @Override
  public UUID getId() {
    return id;
  }

  @Override
  public boolean isNew() {
    return isNew;
  }

  @PrePersist
  void onCreate() {
    createdAt = Instant.now();
  }

  @PostLoad
  @PostPersist
  void markPersisted() {
    isNew = false;
  }

  String storageKey() {
    return storageKey;
  }

  String contentType() {
    return contentType;
  }

  long sizeBytes() {
    return sizeBytes;
  }
}
