package com.snapserve.shared;

import java.time.DateTimeException;
import java.time.ZoneId;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Scheduling settings shared by modules.
 *
 * @param timeZone the one zone the deployment works in. Working hours are wall-clock times in this
 *     zone and bookings are stored in UTC, so converting between them (including across daylight
 *     saving changes) is the slot calculation's job, never the pro's.
 */
@ConfigurationProperties(prefix = "app.scheduling")
public record SchedulingProperties(@DefaultValue("Asia/Kolkata") String timeZone) {

  public SchedulingProperties {
    try {
      ZoneId.of(timeZone);
    } catch (DateTimeException e) {
      throw new IllegalArgumentException(
          "app.scheduling.time-zone is not a time zone: " + timeZone);
    }
  }

  public ZoneId zone() {
    return ZoneId.of(timeZone);
  }
}
