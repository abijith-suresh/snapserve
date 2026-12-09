package com.snapserve.shared.web;

import io.swagger.v3.oas.models.Components;
import io.swagger.v3.oas.models.OpenAPI;
import io.swagger.v3.oas.models.info.Info;
import io.swagger.v3.oas.models.security.SecurityScheme;
import io.swagger.v3.oas.models.servers.Server;
import java.util.List;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

/** OpenAPI metadata. The spec is committed and the frontend client is generated from it. */
@Configuration
public class OpenApiConfig {

  /** Security scheme name referenced by {@code @SecurityRequirement} on protected endpoints. */
  public static final String BEARER = "bearerAuth";

  @Bean
  OpenAPI snapServeOpenApi() {
    return new OpenAPI()
        .info(
            new Info()
                .title("SnapServe API")
                .version("v1")
                .description("Booking marketplace for home services. Errors are problem+json."))
        // Relative server: paths already carry /api/v1, and the spec stays host-independent.
        .servers(List.of(new Server().url("/")))
        .components(
            new Components()
                .addSecuritySchemes(
                    BEARER,
                    new SecurityScheme()
                        .type(SecurityScheme.Type.HTTP)
                        .scheme("bearer")
                        .bearerFormat("JWT")
                        .description("Short-lived access token from login, register or refresh")));
  }
}
