package com.snapserve.catalog;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;

/** A city pros can serve. Admin-managed reference data; this module only reads it so far. */
@Entity
@Table(name = "cities")
class City {

  @Id private UUID id;

  @Column(nullable = false, length = 64)
  private String slug;

  @Column(nullable = false, length = 80)
  private String name;

  @Column(length = 80)
  private String state;

  @Column(name = "sort_order", nullable = false)
  private int sortOrder;

  @Column(nullable = false)
  private boolean active;

  protected City() {}

  boolean isActive() {
    return active;
  }

  int sortOrder() {
    return sortOrder;
  }

  String name() {
    return name;
  }

  CitySummary toSummary() {
    return new CitySummary(id, slug, name, state);
  }
}
