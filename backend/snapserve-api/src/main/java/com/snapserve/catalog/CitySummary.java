package com.snapserve.catalog;

import java.util.UUID;

/** What other modules and the web layer may know about a city. */
public record CitySummary(UUID id, String slug, String name, String state) {}
