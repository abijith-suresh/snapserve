package com.snapserve.shared.logging;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.UUID;
import java.util.regex.Pattern;
import org.slf4j.MDC;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Gives every request an ID: the inbound {@code X-Request-Id} when it is well-formed, otherwise a
 * generated UUID. The ID goes into the logging MDC, the response header and (via {@link
 * #currentRequestId()}) problem+json bodies. Runs before Spring Security so 401/403 get it too.
 */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE)
public class RequestIdFilter extends OncePerRequestFilter {

  public static final String HEADER = "X-Request-Id";
  public static final String MDC_KEY = "requestId";

  private static final Pattern VALID = Pattern.compile("[A-Za-z0-9._-]{1,128}");

  /** The request ID bound to the current thread, or {@code null} outside a request. */
  public static String currentRequestId() {
    return MDC.get(MDC_KEY);
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain chain)
      throws ServletException, IOException {
    var inbound = request.getHeader(HEADER);
    var requestId =
        inbound != null && VALID.matcher(inbound).matches()
            ? inbound
            : UUID.randomUUID().toString();
    MDC.put(MDC_KEY, requestId);
    response.setHeader(HEADER, requestId);
    try {
      chain.doFilter(request, response);
    } finally {
      MDC.remove(MDC_KEY);
    }
  }
}
