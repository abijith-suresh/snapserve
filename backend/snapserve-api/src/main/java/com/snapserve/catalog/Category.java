package com.snapserve.catalog;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;

/** A service category. Admin-managed reference data; this module only reads it so far. */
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

  protected Category() {}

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
