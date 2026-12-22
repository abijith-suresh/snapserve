package com.snapserve.demo;

import static org.assertj.core.api.Assertions.assertThat;

import com.snapserve.support.EmptyDatabaseConfig;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.Import;
import org.springframework.core.env.Environment;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

/** Without the demo profile an empty database stays empty, but for the configured admin. */
@SpringBootTest
@ActiveProfiles("test")
@Import(EmptyDatabaseConfig.class)
class DemoProfileOffTest {

  @Autowired ApplicationContext context;
  @Autowired Environment environment;
  @Autowired JdbcTemplate jdbc;

  @Test
  void nothingIsSeeded() {
    assertThat(environment.getActiveProfiles()).containsExactly("test");
    assertThat(context.getBeanNamesForType(DemoSeeder.class)).isEmpty();
    assertThat(jdbc.queryForList("SELECT email FROM accounts", String.class))
        .containsExactly("admin@snapserve.test");
  }
}
