package com.snapserve.shared.security;

import com.nimbusds.jose.jwk.source.ImmutableSecret;
import java.nio.charset.StandardCharsets;
import java.util.Collection;
import java.util.List;
import java.util.Locale;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.oauth2.server.resource.web.BearerTokenResolver;
import org.springframework.security.oauth2.server.resource.web.DefaultBearerTokenResolver;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;
import org.springframework.web.filter.CorsFilter;

@Configuration
@EnableMethodSecurity
public class SecurityConfig {

  /** A canonical UUID, any case: the only path segment public pro routes accept as an id. */
  static final String UUID_PATTERN =
      "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";

  /** The JWT claim holding the account's single role, e.g. {@code CUSTOMER}. */
  public static final String ROLE_CLAIM = "role";

  /**
   * Auth endpoints authenticate with the refresh cookie or credentials, never a bearer token. An
   * expired access token sent along must not get a refresh or logout rejected.
   */
  static final String AUTH_PATH_PREFIX = "/api/v1/auth/";

  @Bean
  SecurityFilterChain securityFilterChain(
      HttpSecurity http,
      JwtAuthenticationConverter jwtAuthenticationConverter,
      ProblemDetailSecurityHandlers problemHandlers,
      CorsConfigurationSource corsSource,
      ProblemCorsProcessor corsProcessor)
      throws Exception {
    return http.csrf(AbstractHttpConfigurer::disable)
        // CORS runs in our own filter (below) so rejections are problem+json.
        .cors(AbstractHttpConfigurer::disable)
        .sessionManagement(
            session -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
        .authorizeHttpRequests(authorization ->
            authorization
                .requestMatchers(HttpMethod.OPTIONS, "/**")
                .permitAll()
                .requestMatchers(
                    "/actuator/health/**",
                    "/api/v1/auth/**",
                    "/v3/api-docs/**",
                    "/swagger-ui/**",
                    "/swagger-ui.html")
                .permitAll()
                .requestMatchers(
                    HttpMethod.GET, "/api/v1/categories", "/api/v1/cities", "/api/v1/media/*")
                .permitAll()
                .requestMatchers(HttpMethod.HEAD, "/api/v1/media/*")
                .permitAll()
                .requestMatchers("/api/v1/admin/**")
                .hasRole("ADMIN")
                .requestMatchers("/api/v1/providers/me/**")
                .hasRole("PROVIDER")
                // Only customers book; a pro can never book anyone, themselves included.
                .requestMatchers(HttpMethod.POST, "/api/v1/bookings")
                .hasRole("CUSTOMER")
                .requestMatchers("/api/v1/me/address")
                .hasRole("CUSTOMER")
                // Discovery: anyone may find pros. Only a UUID matches {id}, so a later GET such
                // as /providers/stats stays private unless it is opened on purpose.
                .requestMatchers(
                    HttpMethod.GET,
                    "/api/v1/providers",
                    "/api/v1/providers/{id:" + UUID_PATTERN + "}",
                    "/api/v1/providers/{id:" + UUID_PATTERN + "}/reviews",
                    "/api/v1/providers/{id:" + UUID_PATTERN + "}/slots")
                .permitAll()
                .anyRequest()
                .authenticated())
        .exceptionHandling(exceptions ->
            exceptions
                .authenticationEntryPoint(problemHandlers)
                .accessDeniedHandler(problemHandlers))
        .oauth2ResourceServer(oauth2 ->
            oauth2
                .bearerTokenResolver(bearerTokenResolver())
                .authenticationEntryPoint(problemHandlers)
                .accessDeniedHandler(problemHandlers)
                .jwt(jwt -> jwt.jwtAuthenticationConverter(jwtAuthenticationConverter)))
        .addFilterBefore(corsFilter(corsSource, corsProcessor), CorsFilter.class)
        .build();
  }

  /** Ignores the Authorization header on auth endpoints; elsewhere behaves as the default. */
  static BearerTokenResolver bearerTokenResolver() {
    var standard = new DefaultBearerTokenResolver();
    return request ->
        request.getRequestURI().startsWith(request.getContextPath() + AUTH_PATH_PREFIX)
            ? null
            : standard.resolve(request);
  }

  /** Rejected cross-origin requests get a problem+json 403 instead of an empty body. */
  private static CorsFilter corsFilter(
      CorsConfigurationSource source, ProblemCorsProcessor processor) {
    var filter = new CorsFilter(source);
    filter.setCorsProcessor(processor);
    return filter;
  }

  @Bean
  JwtDecoder jwtDecoder(JwtProperties properties) {
    return NimbusJwtDecoder.withSecretKey(signingKey(properties))
        .macAlgorithm(MacAlgorithm.HS512)
        .build();
  }

  private static SecretKeySpec signingKey(JwtProperties properties) {
    return new SecretKeySpec(properties.secret().getBytes(StandardCharsets.UTF_8), "HmacSHA512");
  }

  @Bean
  JwtEncoder jwtEncoder(JwtProperties properties) {
    return new NimbusJwtEncoder(new ImmutableSecret<>(signingKey(properties)));
  }

  @Bean
  PasswordEncoder passwordEncoder() {
    return new BCryptPasswordEncoder();
  }

  @Bean
  JwtAuthenticationConverter jwtAuthenticationConverter() {
    var converter = new JwtAuthenticationConverter();
    converter.setJwtGrantedAuthoritiesConverter(this::extractAuthorities);
    return converter;
  }

  @Bean
  CorsConfigurationSource corsConfigurationSource(CorsProperties properties) {
    var configuration = new CorsConfiguration();
    configuration.setAllowedOrigins(properties.allowedOrigins());
    configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
    configuration.setAllowedHeaders(List.of("Authorization", "Content-Type", "Accept"));
    configuration.setExposedHeaders(List.of("Location", "X-Request-Id"));
    // The refresh token is a cookie, so direct cross-origin callers must send credentials.
    configuration.setAllowCredentials(true);
    configuration.setMaxAge(3600L);

    var source = new UrlBasedCorsConfigurationSource();
    source.registerCorsConfiguration("/**", configuration);
    return source;
  }

  /** Access tokens carry exactly one {@code role} claim, as an account has exactly one role. */
  private Collection<GrantedAuthority> extractAuthorities(Jwt jwt) {
    var role = jwt.getClaimAsString(ROLE_CLAIM);
    if (role == null || role.isBlank()) {
      return List.of();
    }
    return List.of(new SimpleGrantedAuthority("ROLE_" + role.toUpperCase(Locale.ROOT)));
  }
}
