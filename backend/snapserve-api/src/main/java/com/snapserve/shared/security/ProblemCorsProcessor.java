package com.snapserve.shared.security;

import com.snapserve.shared.logging.RequestIdFilter;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.LinkedHashMap;
import org.springframework.http.HttpStatus;
import org.springframework.http.server.ServerHttpResponse;
import org.springframework.stereotype.Component;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.DefaultCorsProcessor;
import tools.jackson.databind.json.JsonMapper;

/**
 * Standard CORS checks, but a rejected request gets the same problem+json 403 as every other error
 * instead of Spring's plain-text "Invalid CORS request".
 */
@Component
public class ProblemCorsProcessor extends DefaultCorsProcessor {

  static final String DETAIL = "This origin is not allowed to call the SnapServe API";

  private static final ThreadLocal<String> CURRENT_PATH = new ThreadLocal<>();

  private final JsonMapper jsonMapper;

  ProblemCorsProcessor(JsonMapper jsonMapper) {
    this.jsonMapper = jsonMapper;
  }

  @Override
  public boolean processRequest(
      CorsConfiguration config, HttpServletRequest request, HttpServletResponse response)
      throws IOException {
    CURRENT_PATH.set(request.getRequestURI());
    try {
      return super.processRequest(config, request, response);
    } finally {
      CURRENT_PATH.remove();
    }
  }

  @Override
  protected void rejectRequest(ServerHttpResponse response) throws IOException {
    var status = HttpStatus.FORBIDDEN;
    var body = new LinkedHashMap<String, Object>();
    body.put("type", "about:blank");
    body.put("title", status.getReasonPhrase());
    body.put("status", status.value());
    body.put("detail", DETAIL);
    body.put("instance", CURRENT_PATH.get());
    var requestId = RequestIdFilter.currentRequestId();
    if (requestId != null) {
      body.put("requestId", requestId);
    }
    response.setStatusCode(status);
    response.getHeaders().set("Content-Type", "application/problem+json");
    response.getBody().write(jsonMapper.writeValueAsString(body).getBytes(StandardCharsets.UTF_8));
    response.flush();
  }
}
