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
 * Postgres however many context shapes the tests use. It is not a bean, because a context closing
 * (or being evicted from the context cache) must not stop it. Because every context shares it,
 * tests must not assume an empty database.
 *
 * <p>A JVM shutdown hook stops and removes it when the test JVM exits normally. Ryuk, where it
 * runs, also removes it if the JVM is killed; under Podman Ryuk is disabled, so a killed test JVM
 * can leave the container behind.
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
    Runtime.getRuntime()
        .addShutdownHook(new Thread(postgres::stop, "postgres-test-container-stop"));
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
