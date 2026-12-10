package com.snapserve.catalog.web;

import com.snapserve.catalog.CatalogService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping(path = "/api/v1", produces = MediaType.APPLICATION_JSON_VALUE)
@Tag(name = "Catalog", description = "Service categories and cities")
class CatalogController {

  private final CatalogService catalog;

  CatalogController(CatalogService catalog) {
    this.catalog = catalog;
  }

  @GetMapping("/categories")
  @Operation(
      operationId = "listCategories",
      summary = "Active service categories, in display order")
  @ApiResponse(responseCode = "200", description = "The categories")
  List<CategoryResponse> categories() {
    return catalog.activeCategories().stream().map(CategoryResponse::from).toList();
  }

  @GetMapping("/cities")
  @Operation(operationId = "listCities", summary = "Active cities pros can serve, in display order")
  @ApiResponse(responseCode = "200", description = "The cities")
  List<CityResponse> cities() {
    return catalog.activeCities().stream().map(CityResponse::from).toList();
  }
}
