package com.snapserve.catalog;

import java.util.UUID;

/** A city as an admin manages it: what {@link CitySummary} leaves out is whether it is offered. */
public record CityEntry(UUID id, String slug, String name, String state, boolean active) {}
