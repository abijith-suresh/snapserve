package com.snapserve.admin.web;

import com.snapserve.shared.web.ApiProblem;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/** The 400, 404 and 409 an admin change can answer with. */
@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
@ApiResponse(
    responseCode = "400",
    description = "A field is missing or invalid; see fieldErrors",
    content =
        @Content(
            mediaType = ApiProblem.MEDIA_TYPE,
            schema = @Schema(implementation = ApiProblem.class)))
@ApiResponse(
    responseCode = "404",
    description = "No such thing",
    content =
        @Content(
            mediaType = ApiProblem.MEDIA_TYPE,
            schema = @Schema(implementation = ApiProblem.class)))
@ApiResponse(
    responseCode = "409",
    description = "Not possible as things stand; see detail",
    content =
        @Content(
            mediaType = ApiProblem.MEDIA_TYPE,
            schema = @Schema(implementation = ApiProblem.class)))
@interface ProblemResponse {}
