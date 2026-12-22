package com.snapserve.catalog;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** A service category. Admin-managed reference data; nothing is ever deleted. */
@Entity
@Table(name = "categories")
class Category {

  @Id private UUID id;

  @Column(nullable = false, length = 64)
  private String slug;

  @Column(nullable = false, length = 80)
  private String name;

  @Column(length = 200)
  private String description;

  @Column(name = "sort_order", nullable = false)
  private int sortOrder;

  @Column(nullable = false)
  private boolean active;

  /** Left to the database default on insert, then kept by the application. */
  @Column(name = "updated_at", insertable = false)
  private Instant updatedAt;

  protected Category() {}

  Category(UUID id, String slug, String name, String description, int sortOrder) {
    this.id = id;
    this.slug = slug;
    this.name = name;
    this.description = description;
    this.sortOrder = sortOrder;
    this.active = true;
  }

  void change(String name, String description, boolean active) {
    this.name = name;
    this.description = description;
    this.active = active;
  }

  void moveTo(int sortOrder) {
    this.sortOrder = sortOrder;
  }

  @PreUpdate
  void onUpdate() {
    updatedAt = Instant.now();
  }

  UUID id() {
    return id;
  }

  String slug() {
    return slug;
  }

  String description() {
    return description;
  }

  boolean isActive() {
    return active;
  }

  int sortOrder() {
    return sortOrder;
  }

  String name() {
    return name;
  }

  CategorySummary toSummary() {
    return new CategorySummary(id, slug, name, description, active);
  }
}
