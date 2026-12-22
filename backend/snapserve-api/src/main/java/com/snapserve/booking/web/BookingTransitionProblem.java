package com.snapserve.booking.web;

import com.snapserve.booking.BookingStatus;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;

/**
 * Documentation-only shape of a 409 from a booking transition: the usual problem, plus the status
 * the booking is in now, so a client holding a stale copy knows what happened. Never instantiated.
 */
@Schema(
    name = "BookingTransitionProblem",
    description = "A problem+json refusal of a booking transition")
record BookingTransitionProblem(
    @Schema(example = "about:blank") String type,
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "Conflict") String title,
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "409") int status,
    @Schema(
            requiredMode = RequiredMode.REQUIRED,
            example = "This booking was cancelled, so it can’t be accepted.")
        String detail,
    @Schema(
            requiredMode = RequiredMode.REQUIRED,
            example = "/api/v1/bookings/6f1c2d4e-0000-4000-8000-000000000000/accept")
        String instance,
    @Schema(description = "Correlates the response with server logs") String requestId,
    @Schema(description = "The status the booking is in now") BookingStatus bookingStatus) {}
