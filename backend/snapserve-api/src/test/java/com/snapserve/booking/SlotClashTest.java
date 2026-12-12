package com.snapserve.booking;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.SQLException;
import org.hibernate.exception.ConstraintViolationException;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataIntegrityViolationException;

/** {@link BookingService#isSlotClash} tells the start-time backstop from other integrity errors. */
class SlotClashTest {

  @Test
  void theOneLiveBookingPerStartIndexIsASlotClash() {
    assertThat(BookingService.isSlotClash(failure(BookingService.ONE_ACTIVE_PER_START))).isTrue();
  }

  @Test
  void otherConstraintsAreNot() {
    assertThat(BookingService.isSlotClash(failure("bookings_customer_id_fkey"))).isFalse();
    // Naming the index in a message isn't enough: only the violated constraint counts.
    assertThat(
            BookingService.isSlotClash(
                new DataIntegrityViolationException(
                    "near bookings_provider_active_start_key",
                    new SQLException("check constraint failed"))))
        .isFalse();
    assertThat(BookingService.isSlotClash(failure(null))).isFalse();
  }

  private static DataIntegrityViolationException failure(String constraint) {
    var sql = new SQLException("duplicate key value violates unique constraint", "23505");
    return new DataIntegrityViolationException(
        "could not execute statement",
        new ConstraintViolationException("could not execute statement", sql, constraint));
  }
}
