package com.snapserve.catalog.web;

import com.snapserve.catalog.CitySummary;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import java.util.UUID;

@Schema(name = "City", description = "A city pros can serve")
public record CityResponse(
    @Schema(requiredMode = RequiredMode.REQUIRED) UUID id,
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "bengaluru") String slug,
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "Bengaluru") String name,
    @Schema(example = "Karnataka") String state) {

  public static CityResponse from(CitySummary city) {
    return new CityResponse(city.id(), city.slug(), city.name(), city.state());
  }
}
