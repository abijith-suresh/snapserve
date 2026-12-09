package com.snapserve.shared.exception;

import java.time.Duration;
import org.springframework.http.HttpStatus;

/** A 429: the caller is being throttled and may try again after {@link #retryAfter()}. */
public class TooManyRequestsException extends ApiException {

  private final Duration retryAfter;

  public TooManyRequestsException(String message, Duration retryAfter) {
    super(HttpStatus.TOO_MANY_REQUESTS, message);
    this.retryAfter = retryAfter;
  }

  public Duration retryAfter() {
    return retryAfter;
  }

  /** The {@code Retry-After} header value: whole seconds, rounded up, at least one. */
  public long retryAfterSeconds() {
    var seconds = (retryAfter.toMillis() + 999) / 1000;
    return Math.max(1, seconds);
  }
}
