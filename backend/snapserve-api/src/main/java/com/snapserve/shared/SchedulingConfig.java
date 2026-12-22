package com.snapserve.shared;

import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/** Turns on {@code @Scheduled} jobs, such as expiring unanswered booking requests. */
@Configuration(proxyBeanMethods = false)
@EnableScheduling
class SchedulingConfig {}
