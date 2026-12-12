package com.snapserve.shared.exception;

import com.snapserve.shared.logging.RequestIdFilter;
import java.net.URI;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.security.core.AuthenticationException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.ServletWebRequest;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.exc.InvalidFormatException;

/** Turns every failure into an {@code application/problem+json} response. */
@RestControllerAdvice
public class GlobalExceptionHandler extends ResponseEntityExceptionHandler {

  private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

  @ExceptionHandler(ApiException.class)
  ResponseEntity<Object> handleApiException(ApiException exception, WebRequest request) {
    var problem = ProblemDetail.forStatusAndDetail(exception.status(), exception.getMessage());
    if (!exception.fieldErrors().isEmpty()) {
      problem.setProperty("fieldErrors", new LinkedHashMap<>(exception.fieldErrors()));
    }
    exception.properties().forEach(problem::setProperty);
    var headers = new HttpHeaders();
    if (exception instanceof TooManyRequestsException throttled) {
      headers.set(HttpHeaders.RETRY_AFTER, Long.toString(throttled.retryAfterSeconds()));
    }
    return handleExceptionInternal(exception, problem, headers, exception.status(), request);
  }

  @ExceptionHandler(AuthenticationException.class)
  ResponseEntity<Object> handleAuthentication(
      AuthenticationException exception, WebRequest request) {
    return problem(exception, HttpStatus.UNAUTHORIZED, "Authentication is required", request);
  }

  @ExceptionHandler(AccessDeniedException.class)
  ResponseEntity<Object> handleAccessDenied(AccessDeniedException exception, WebRequest request) {
    return problem(
        exception, HttpStatus.FORBIDDEN, "You do not have permission to do this", request);
  }

  @ExceptionHandler(Exception.class)
  ResponseEntity<Object> handleUnexpected(Exception exception, WebRequest request) {
    log.error("Unhandled exception", exception);
    return problem(exception, HttpStatus.INTERNAL_SERVER_ERROR, "Unexpected server error", request);
  }

  @Override
  protected ResponseEntity<Object> handleMethodArgumentNotValid(
      MethodArgumentNotValidException exception,
      HttpHeaders headers,
      HttpStatusCode status,
      WebRequest request) {
    var problem =
        ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, "Request validation failed");
    Map<String, String> fieldErrors = new LinkedHashMap<>();
    exception
        .getBindingResult()
        .getFieldErrors()
        .forEach(error -> fieldErrors.putIfAbsent(error.getField(), error.getDefaultMessage()));
    problem.setProperty("fieldErrors", fieldErrors);
    return handleExceptionInternal(exception, problem, headers, status, request);
  }

  /** An upload past the multipart cap, which sits just above the 5 MB the services enforce. */
  @Override
  protected ResponseEntity<Object> handleMaxUploadSizeExceededException(
      MaxUploadSizeExceededException exception,
      HttpHeaders headers,
      HttpStatusCode status,
      WebRequest request) {
    var message = "The file must be 5 MB or smaller";
    var problem = ProblemDetail.forStatusAndDetail(HttpStatus.CONTENT_TOO_LARGE, message);
    problem.setProperty("fieldErrors", Map.of("file", message));
    return handleExceptionInternal(exception, problem, headers, status, request);
  }

  /**
   * Unreadable bodies are a 400. When Jackson can name the offending field (a wrong type, or a
   * value outside an enum), it is reported in {@code fieldErrors} like a validation failure.
   */
  @Override
  protected ResponseEntity<Object> handleHttpMessageNotReadable(
      HttpMessageNotReadableException exception,
      HttpHeaders headers,
      HttpStatusCode status,
      WebRequest request) {
    var problem =
        ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, "Request body could not be read");
    if (exception.getMostSpecificCause() instanceof JacksonException jackson) {
      var field =
          jackson.getPath().stream()
              .map(JacksonException.Reference::getPropertyName)
              .filter(Objects::nonNull)
              .reduce((parent, child) -> parent + "." + child);
      if (field.isPresent()) {
        problem.setDetail("Request validation failed");
        problem.setProperty("fieldErrors", Map.of(field.get(), invalidValueMessage(jackson)));
      }
    }
    return handleExceptionInternal(exception, problem, headers, status, request);
  }

  private static String invalidValueMessage(JacksonException exception) {
    if (exception instanceof InvalidFormatException invalid
        && invalid.getTargetType() != null
        && invalid.getTargetType().isEnum()) {
      var allowed =
          Arrays.stream(invalid.getTargetType().getEnumConstants())
              .map(Object::toString)
              .collect(Collectors.joining(", "));
      return "Must be one of: " + allowed;
    }
    return "Has an invalid value";
  }

  @Override
  protected ResponseEntity<Object> handleExceptionInternal(
      Exception exception,
      Object body,
      HttpHeaders headers,
      HttpStatusCode statusCode,
      WebRequest request) {
    var response = super.handleExceptionInternal(exception, body, headers, statusCode, request);
    if (response != null && response.getBody() instanceof ProblemDetail problem) {
      var requestId = RequestIdFilter.currentRequestId();
      if (requestId != null) {
        problem.setProperty("requestId", requestId);
      }
    }
    if (response != null
        && response.getBody() instanceof ProblemDetail problem
        && problem.getInstance() == null
        && request instanceof ServletWebRequest servletRequest) {
      problem.setInstance(URI.create(servletRequest.getRequest().getRequestURI()));
    }
    return response;
  }

  private ResponseEntity<Object> problem(
      Exception exception, HttpStatus status, String detail, WebRequest request) {
    var problem = ProblemDetail.forStatusAndDetail(status, detail);
    return handleExceptionInternal(exception, problem, new HttpHeaders(), status, request);
  }
}
