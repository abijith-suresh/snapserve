package com.snapserve.catalog;

import java.util.UUID;

/** What other modules and the web layer may know about a category. */
public record CategorySummary(
    UUID id, String slug, String name, String description, boolean active) {}
