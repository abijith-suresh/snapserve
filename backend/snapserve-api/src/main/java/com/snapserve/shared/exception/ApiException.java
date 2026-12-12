package com.snapserve.shared.exception;

import java.util.Map;
import org.springframework.http.HttpStatus;

/**
 * A failure the client can act on. The message becomes the problem+json {@code detail}; optional
 * field errors land in {@code fieldErrors}, keyed by request field name, and optional properties
 * become extra members of the problem, for answers the client needs to recover.
 */
public class ApiException extends RuntimeException {

  private final HttpStatus status;
  private final Map<String, String> fieldErrors;
  private final Map<String, Object> properties;

  public ApiException(HttpStatus status, String message) {
    this(status, message, Map.of());
  }

  public ApiException(HttpStatus status, String message, Map<String, String> fieldErrors) {
    this(status, message, fieldErrors, Map.of());
  }

  public ApiException(
      HttpStatus status,
      String message,
      Map<String, String> fieldErrors,
      Map<String, Object> properties) {
    super(message);
    this.status = status;
    this.fieldErrors = Map.copyOf(fieldErrors);
    this.properties = Map.copyOf(properties);
  }

  public HttpStatus status() {
    return status;
  }

  public Map<String, String> fieldErrors() {
    return fieldErrors;
  }

  public Map<String, Object> properties() {
    return properties;
  }
}
