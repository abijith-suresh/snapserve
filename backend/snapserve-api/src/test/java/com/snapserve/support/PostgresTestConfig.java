package com.snapserve.support;

import java.util.Map;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.test.context.DynamicPropertyRegistrar;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * Real Postgres for integration tests; Flyway migrates it and Hibernate validates the schema.
 *
 * <p>One container per test JVM, shared by every Spring context, so a test run starts exactly one
 * Postgres however many context shapes the tests use. It is not a bean: a context closing (or being
 * evicted from the context cache) must not stop it. Testcontainers removes it when the JVM exits,
 * through Ryuk or, where Ryuk is disabled (Podman), a JVM shutdown hook.
 */
@TestConfiguration(proxyBeanMethods = false)
public class PostgresTestConfig {

  private static final long MEMORY_LIMIT_BYTES = 512L * 1024 * 1024;

  private static final PostgreSQLContainer POSTGRES = startPostgres();

  private static PostgreSQLContainer startPostgres() {
    PostgreSQLContainer postgres =
        new PostgreSQLContainer("postgres:17-alpine")
            // Throwaway data: keep it in memory and skip the durability work.
            .withTmpFs(Map.of("/var/lib/postgresql/data", "rw"))
            .withCommand(
                "postgres",
                "-c",
                "fsync=off",
                "-c",
                "synchronous_commit=off",
                "-c",
                "full_page_writes=off")
            .withCreateContainerCmdModifier(
                cmd -> cmd.getHostConfig().withMemory(MEMORY_LIMIT_BYTES));
    postgres.start();
    return postgres;
  }

  @Bean
  DynamicPropertyRegistrar postgresProperties() {
    return registry -> {
      registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
      registry.add("spring.datasource.username", POSTGRES::getUsername);
      registry.add("spring.datasource.password", POSTGRES::getPassword);
    };
  }
}
