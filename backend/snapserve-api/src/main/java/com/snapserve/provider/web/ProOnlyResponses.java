package com.snapserve.provider.web;

import com.snapserve.shared.web.ApiProblem;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/** The 401 and 403 every pro-only operation can answer with, documented once. */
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
    description = "Not a pro, a suspended account, or another pro's service",
    content =
        @Content(
            mediaType = ApiProblem.MEDIA_TYPE,
            schema = @Schema(implementation = ApiProblem.class)))
@interface ProOnlyResponses {}
