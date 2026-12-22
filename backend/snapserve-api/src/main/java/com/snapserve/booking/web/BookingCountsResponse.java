package com.snapserve.booking.web;

import com.snapserve.booking.BookingService.Counts;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;

@Schema(name = "BookingCounts", description = "How many of the account's bookings are open")
public record BookingCountsResponse(
    @Schema(requiredMode = RequiredMode.REQUIRED, description = "Waiting for the pro's answer")
        long requested,
    @Schema(requiredMode = RequiredMode.REQUIRED, description = "Confirmed and not yet ended")
        long upcoming,
    @Schema(
            requiredMode = RequiredMode.REQUIRED,
            description = "Confirmed and ended, waiting for the pro to mark them completed")
        long awaitingCompletion) {

  static BookingCountsResponse from(Counts counts) {
    return new BookingCountsResponse(
        counts.requested(), counts.upcoming(), counts.awaitingCompletion());
  }
}
