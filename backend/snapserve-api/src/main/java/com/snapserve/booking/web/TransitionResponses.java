package com.snapserve.booking.web;

import com.snapserve.shared.web.ApiProblem;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/** The errors every booking transition can answer with, documented once. */
@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
@ApiResponse(
    responseCode = "401",
    description = "Missing, invalid or expired access token",
    content =
        @Content(
            mediaType = ApiProblem.MEDIA_TYPE,
            schema = @Schema(implementation = ApiProblem.class)))
@ApiResponse(
    responseCode = "403",
    description = "A suspended account",
    content =
        @Content(
            mediaType = ApiProblem.MEDIA_TYPE,
            schema = @Schema(implementation = ApiProblem.class)))
@ApiResponse(
    responseCode = "404",
    description =
        "No such booking, or the action isn't this account's to take, for example the customer"
            + " accepting",
    content =
        @Content(
            mediaType = ApiProblem.MEDIA_TYPE,
            schema = @Schema(implementation = ApiProblem.class)))
@ApiResponse(
    responseCode = "409",
    description =
        "The booking's status or time rules the action out, for example a request the customer"
            + " has just cancelled; bookingStatus says where it stands now",
    content =
        @Content(
            mediaType = ApiProblem.MEDIA_TYPE,
            schema = @Schema(implementation = BookingTransitionProblem.class)))
@ApiResponse(
    responseCode = "503",
    description = "Someone else is changing this booking right now; try again in a moment",
    content =
        @Content(
            mediaType = ApiProblem.MEDIA_TYPE,
            schema = @Schema(implementation = ApiProblem.class)))
@interface TransitionResponses {}
