package com.snapserve.provider;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.LocalTime;
import java.util.UUID;

/**
 * One range a pro works on one weekday (1 = Monday to 7 = Sunday, ISO), as wall-clock times in the
 * deployment's time zone. A day may have several ranges; {@link WorkingHoursService} keeps them
 * from overlapping, and the table keeps them on 30-minute boundaries.
 */
@Entity
@Table(name = "working_hours")
class WorkingHours {

  @Id
  @GeneratedValue(strategy = GenerationType.UUID)
  private UUID id;

  @Column(name = "provider_id", nullable = false, updatable = false)
  private UUID providerId;

  @Column(name = "day_of_week", nullable = false)
  private int dayOfWeek;

  @Column(name = "start_time", nullable = false)
  private LocalTime startTime;

  @Column(name = "end_time", nullable = false)
  private LocalTime endTime;

  protected WorkingHours() {}

  WorkingHours(UUID providerId, int dayOfWeek, LocalTime startTime, LocalTime endTime) {
    this.providerId = providerId;
    this.dayOfWeek = dayOfWeek;
    this.startTime = startTime;
    this.endTime = endTime;
  }

  int dayOfWeek() {
    return dayOfWeek;
  }

  LocalTime startTime() {
    return startTime;
  }

  LocalTime endTime() {
    return endTime;
  }
}
