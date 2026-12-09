package com.snapserve.shared.web;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import java.util.Map;

/**
 * Documentation-only shape of every {@code application/problem+json} error body, so the OpenAPI
 * spec (and the client generated from it) describes errors precisely. Responses are rendered from
 * Spring's {@code ProblemDetail}; this record is never instantiated.
 */
@Schema(name = "ApiProblem", description = "RFC 9457 problem details returned for every error")
public record ApiProblem(
    @Schema(example = "about:blank") String type,
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "Bad Request") String title,
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "400") int status,
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "Request validation failed")
        String detail,
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "/api/v1/auth/register")
        String instance,
    @Schema(description = "Correlates the response with server logs") String requestId,
    @Schema(
            description = "Per-field messages, keyed by request field name",
            example = "{\"email\": \"An account with this email already exists\"}")
        Map<String, String> fieldErrors) {

  public static final String MEDIA_TYPE = "application/problem+json";
}
