package com.snapserve.shared.exception;

import java.util.Map;
import org.springframework.http.HttpStatus;

/**
 * A failure the client can act on. The message becomes the problem+json {@code detail}; optional
 * field errors land in {@code fieldErrors}, keyed by request field name.
 */
public class ApiException extends RuntimeException {

  private final HttpStatus status;
  private final Map<String, String> fieldErrors;

  public ApiException(HttpStatus status, String message) {
    this(status, message, Map.of());
  }

  public ApiException(HttpStatus status, String message, Map<String, String> fieldErrors) {
    super(message);
    this.status = status;
    this.fieldErrors = Map.copyOf(fieldErrors);
  }

  public HttpStatus status() {
    return status;
  }

  public Map<String, String> fieldErrors() {
    return fieldErrors;
  }
}
