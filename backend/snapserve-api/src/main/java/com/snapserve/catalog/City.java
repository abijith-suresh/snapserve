package com.snapserve.catalog;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PreUpdate;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** A city pros can serve. Admin-managed reference data; nothing is ever deleted. */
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

  /** Left to the database default on insert, then kept by the application. */
  @Column(name = "updated_at", insertable = false)
  private Instant updatedAt;

  protected City() {}

  City(UUID id, String slug, String name, String state, int sortOrder) {
    this.id = id;
    this.slug = slug;
    this.name = name;
    this.state = state;
    this.sortOrder = sortOrder;
    this.active = true;
  }

  void change(String name, String state, boolean active) {
    this.name = name;
    this.state = state;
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

  String state() {
    return state;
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

  CityEntry toEntry() {
    return new CityEntry(id, slug, name, state, active);
  }

  CitySummary toSummary() {
    return new CitySummary(id, slug, name, state);
  }
}
