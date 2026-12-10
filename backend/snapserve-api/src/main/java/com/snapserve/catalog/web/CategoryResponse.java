package com.snapserve.catalog.web;

import com.snapserve.catalog.CategorySummary;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import java.util.UUID;

@Schema(name = "Category", description = "A service category")
public record CategoryResponse(
    @Schema(requiredMode = RequiredMode.REQUIRED) UUID id,
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "plumbing") String slug,
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "Plumbing") String name,
    @Schema(example = "Leaks, taps, drains, fittings") String description) {

  public static CategoryResponse from(CategorySummary category) {
    return new CategoryResponse(
        category.id(), category.slug(), category.name(), category.description());
  }
}
