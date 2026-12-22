package com.snapserve.admin.web;

import com.snapserve.shared.web.ApiProblem;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

/** The 400 an admin list answers with for a bad filter or page. */
@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
@ApiResponse(
    responseCode = "400",
    description = "A bad filter, page or size; see fieldErrors",
    content =
        @Content(
            mediaType = ApiProblem.MEDIA_TYPE,
            schema = @Schema(implementation = ApiProblem.class)))
@interface BadRequestResponse {}
