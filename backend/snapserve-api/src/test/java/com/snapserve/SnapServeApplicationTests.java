package com.snapserve;

import static org.junit.jupiter.api.Assertions.assertNotNull;

import com.snapserve.support.PostgresTestConfig;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.ActiveProfiles;

@SpringBootTest
@ActiveProfiles("test")
@Import(PostgresTestConfig.class)
class SnapServeApplicationTests {

  @Test
  void contextLoadsAgainstMigratedPostgres(ApplicationContext applicationContext) {
    assertNotNull(applicationContext.getBean(SnapServeApplication.class));
  }
}
