package com.snapserve.booking;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Arrays;
import java.util.stream.Collectors;
import org.junit.jupiter.api.Test;

class BookingStatusTest {

  @Test
  void theSqlListNamesExactlyTheStatusesThatHoldTime() {
    var expected =
        Arrays.stream(BookingStatus.values())
            .filter(BookingStatus::holdsTime)
            .map(status -> "'" + status.name() + "'")
            .collect(Collectors.joining(", ", "(", ")"));

    assertThat(BookingStatus.HOLDS_TIME_SQL).isEqualTo(expected);
  }
}
