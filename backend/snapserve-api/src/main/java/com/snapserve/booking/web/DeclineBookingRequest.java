package com.snapserve.booking.web;

import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.Size;

@Schema(description = "A pro turning a request down")
public record DeclineBookingRequest(
    @Schema(
            description = "An optional note to the customer",
            example = "I’m fully booked that week, sorry.",
            maxLength = 500)
        @Size(max = 500, message = "Use at most 500 characters")
        String note) {}
