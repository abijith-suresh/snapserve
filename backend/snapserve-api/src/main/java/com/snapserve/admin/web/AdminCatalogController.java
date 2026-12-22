package com.snapserve.admin.web;

import com.snapserve.catalog.CatalogAdminService;
import com.snapserve.catalog.CategorySummary;
import com.snapserve.catalog.CityEntry;
import com.snapserve.provider.ProviderVerificationService;
import com.snapserve.shared.web.OpenApiConfig;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/admin")
@Tag(name = "Admin")
class AdminCatalogController {

  private final CatalogAdminService catalog;
  private final ProviderVerificationService pros;

  AdminCatalogController(CatalogAdminService catalog, ProviderVerificationService pros) {
    this.catalog = catalog;
    this.pros = pros;
  }

  @GetMapping(path = "/categories", produces = MediaType.APPLICATION_JSON_VALUE)
  @Operation(
      operationId = "listAdminCategories",
      summary = "Every category, inactive ones too, in display order",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "200", description = "The categories")
  @AdminResponses
  List<AdminCategoryResponse> categories() {
    var services = pros.serviceCountsByCategory();
    return catalog.categories().stream().map(category -> category(category, services)).toList();
  }

  @PostMapping(
      path = "/categories",
      consumes = MediaType.APPLICATION_JSON_VALUE,
      produces = MediaType.APPLICATION_JSON_VALUE)
  @ResponseStatus(HttpStatus.CREATED)
  @Operation(
      operationId = "createCategory",
      summary = "Add a category at the end of the list",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "201", description = "The new category")
  @ProblemResponse
  @AdminResponses
  AdminCategoryResponse createCategory(@RequestBody CreateCategoryRequest body) {
    return category(catalog.createCategory(body.name(), body.description()), Map.of());
  }

  @PatchMapping(
      path = "/categories/{id}",
      consumes = MediaType.APPLICATION_JSON_VALUE,
      produces = MediaType.APPLICATION_JSON_VALUE)
  @Operation(
      operationId = "updateCategory",
      summary = "Rename, describe, activate or deactivate a category",
      description = "The slug never changes.",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "200", description = "The category as saved")
  @ProblemResponse
  @AdminResponses
  AdminCategoryResponse updateCategory(
      @PathVariable UUID id, @RequestBody UpdateCategoryRequest body) {
    var saved = catalog.updateCategory(id, body.name(), body.description(), body.active());
    return category(saved, pros.serviceCountsByCategory());
  }

  @PutMapping(path = "/categories/order", consumes = MediaType.APPLICATION_JSON_VALUE)
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @Operation(
      operationId = "reorderCategories",
      summary = "Set the order of every category at once",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "204", description = "Saved")
  @ProblemResponse
  @AdminResponses
  void reorderCategories(@Valid @RequestBody ReorderRequest body) {
    catalog.reorderCategories(body.ids());
  }

  @GetMapping(path = "/cities", produces = MediaType.APPLICATION_JSON_VALUE)
  @Operation(
      operationId = "listAdminCities",
      summary = "Every city, inactive ones too, in display order",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "200", description = "The cities")
  @AdminResponses
  List<AdminCityResponse> cities() {
    var counts = pros.proCountsByCity();
    return catalog.cities().stream().map(city -> city(city, counts)).toList();
  }

  @PostMapping(
      path = "/cities",
      consumes = MediaType.APPLICATION_JSON_VALUE,
      produces = MediaType.APPLICATION_JSON_VALUE)
  @ResponseStatus(HttpStatus.CREATED)
  @Operation(
      operationId = "createCity",
      summary = "Add a city at the end of the list",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "201", description = "The new city")
  @ProblemResponse
  @AdminResponses
  AdminCityResponse createCity(@RequestBody CreateCityRequest body) {
    return city(catalog.createCity(body.name(), body.state()), Map.of());
  }

  @PatchMapping(
      path = "/cities/{id}",
      consumes = MediaType.APPLICATION_JSON_VALUE,
      produces = MediaType.APPLICATION_JSON_VALUE)
  @Operation(
      operationId = "updateCity",
      summary = "Rename, activate or deactivate a city",
      description = "The slug never changes.",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "200", description = "The city as saved")
  @ProblemResponse
  @AdminResponses
  AdminCityResponse updateCity(@PathVariable UUID id, @RequestBody UpdateCityRequest body) {
    var saved = catalog.updateCity(id, body.name(), body.state(), body.active());
    return city(saved, pros.proCountsByCity());
  }

  @PutMapping(path = "/cities/order", consumes = MediaType.APPLICATION_JSON_VALUE)
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @Operation(
      operationId = "reorderCities",
      summary = "Set the order of every city at once",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "204", description = "Saved")
  @ProblemResponse
  @AdminResponses
  void reorderCities(@Valid @RequestBody ReorderRequest body) {
    catalog.reorderCities(body.ids());
  }

  private static AdminCategoryResponse category(CategorySummary category, Map<UUID, Long> counts) {
    return new AdminCategoryResponse(
        category.id(),
        category.slug(),
        category.name(),
        category.description(),
        category.active(),
        counts.getOrDefault(category.id(), 0L));
  }

  private static AdminCityResponse city(CityEntry city, Map<UUID, Long> counts) {
    return new AdminCityResponse(
        city.id(),
        city.slug(),
        city.name(),
        city.state(),
        city.active(),
        counts.getOrDefault(city.id(), 0L));
  }

  @Schema(name = "AdminCategory")
  record AdminCategoryResponse(
      @Schema(requiredMode = RequiredMode.REQUIRED) UUID id,
      @Schema(requiredMode = RequiredMode.REQUIRED) String slug,
      @Schema(requiredMode = RequiredMode.REQUIRED) String name,
      String description,
      @Schema(requiredMode = RequiredMode.REQUIRED) boolean active,
      @Schema(requiredMode = RequiredMode.REQUIRED, description = "Services in this category")
          long serviceCount) {}

  @Schema(name = "AdminCity")
  record AdminCityResponse(
      @Schema(requiredMode = RequiredMode.REQUIRED) UUID id,
      @Schema(requiredMode = RequiredMode.REQUIRED) String slug,
      @Schema(requiredMode = RequiredMode.REQUIRED) String name,
      String state,
      @Schema(requiredMode = RequiredMode.REQUIRED) boolean active,
      @Schema(requiredMode = RequiredMode.REQUIRED, description = "Pros who serve this city")
          long proCount) {}

  @Schema(name = "CreateCategoryRequest")
  record CreateCategoryRequest(
      @Schema(requiredMode = RequiredMode.REQUIRED) String name, String description) {}

  @Schema(name = "UpdateCategoryRequest", description = "Unset fields are left as they are")
  record UpdateCategoryRequest(String name, String description, Boolean active) {}

  @Schema(name = "CreateCityRequest")
  record CreateCityRequest(
      @Schema(requiredMode = RequiredMode.REQUIRED) String name, String state) {}

  @Schema(name = "UpdateCityRequest", description = "Unset fields are left as they are")
  record UpdateCityRequest(String name, String state, Boolean active) {}

  @Schema(name = "ReorderRequest")
  record ReorderRequest(
      @Schema(requiredMode = RequiredMode.REQUIRED, description = "Every id, in the new order")
          @NotNull(message = "Send every id")
          List<@NotNull UUID> ids) {}
}
