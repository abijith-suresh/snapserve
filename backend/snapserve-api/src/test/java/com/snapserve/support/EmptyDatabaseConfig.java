package com.snapserve.support;

import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.test.context.DynamicPropertyRegistrar;

/**
 * A database of its own in the shared Postgres container, empty when the context starts: for tests
 * of code that acts differently on a database with data in it. Use instead of {@link
 * PostgresTestConfig}.
 */
@TestConfiguration(proxyBeanMethods = false)
public class EmptyDatabaseConfig {

  @Bean
  DynamicPropertyRegistrar emptyDatabaseProperties() {
    return PostgresTestConfig.newDatabase();
  }
}
