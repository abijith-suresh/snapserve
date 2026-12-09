package com.snapserve.support;

import com.snapserve.shared.exception.ApiException;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Test-only endpoints that provoke each error path. Lives in test sources only. */
@RestController
@RequestMapping("/api/v1/test")
public class ProblemTestController {

  private static final Logger log = LoggerFactory.getLogger(ProblemTestController.class);

  record Payload(@NotBlank String name) {}

  @GetMapping("/ok")
  String ok() {
    log.info("ok endpoint reached");
    return "ok";
  }

  @GetMapping("/provider-only")
  @PreAuthorize("hasRole('PROVIDER')")
  String providerOnly() {
    return "provider";
  }

  @PostMapping("/validated")
  Payload validated(@Valid @RequestBody Payload payload) {
    return payload;
  }

  @GetMapping("/conflict")
  void conflict() {
    throw new ApiException(HttpStatus.CONFLICT, "Slot already taken");
  }

  @GetMapping("/boom")
  void boom() {
    throw new IllegalStateException("secret internal detail from com.snapserve.support");
  }
}
