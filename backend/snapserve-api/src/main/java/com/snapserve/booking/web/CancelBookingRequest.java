package com.snapserve.booking.web;

import com.snapserve.booking.BookingStatus;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Size;

@Schema(description = "Calling a booking off")
public record CancelBookingRequest(
    @Schema(
            description = "Why. Required when the pro cancels; optional for the customer.",
            example = "Something came up at home.",
            maxLength = 500)
        @Size(max = 500, message = "Use at most 500 characters")
        String reason,
    @Schema(
            description =
                "The status the booking had when the caller decided to cancel. If it has moved on"
                    + " since, for example the pro just accepted, nothing is cancelled (409).")
        BookingStatus expectedStatus) {}
