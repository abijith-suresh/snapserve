package com.snapserve.catalog;

import java.util.Collection;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** The catalog module's entry point: categories and cities, for the web layer and other modules. */
@Service
@Transactional(readOnly = true)
public class CatalogService {

  private final CategoryRepository categories;
  private final CityRepository cities;

  CatalogService(CategoryRepository categories, CityRepository cities) {
    this.categories = categories;
    this.cities = cities;
  }

  /** Active categories in display order. */
  public List<CategorySummary> activeCategories() {
    return categories.findByActiveTrueOrderBySortOrderAscNameAsc().stream()
        .map(Category::toSummary)
        .toList();
  }

  /** Active cities in display order. */
  public List<CitySummary> activeCities() {
    return cities.findByActiveTrueOrderBySortOrderAscNameAsc().stream()
        .map(City::toSummary)
        .toList();
  }

  /** The active category with this slug; empty when there is none. */
  public Optional<CategorySummary> activeCategoryBySlug(String slug) {
    return categories.findBySlugAndActiveTrue(slug).map(Category::toSummary);
  }

  /** The active city with this slug; empty when there is none. */
  public Optional<CitySummary> activeCityBySlug(String slug) {
    return cities.findBySlugAndActiveTrue(slug).map(City::toSummary);
  }

  /** The category, active or not; empty when there is no such category. */
  public Optional<CategorySummary> category(UUID id) {
    return categories.findById(id).map(Category::toSummary);
  }

  /** Categories by id, active or not; unknown ids are left out. */
  public Map<UUID, CategorySummary> categories(Collection<UUID> ids) {
    return categories.findAllById(new HashSet<>(ids)).stream()
        .map(Category::toSummary)
        .collect(Collectors.toMap(CategorySummary::id, Function.identity()));
  }

  /** Categories by id, active or not, in display order; unknown ids are left out. */
  public List<CategorySummary> categoriesInOrder(Collection<UUID> ids) {
    return categories.findAllById(new HashSet<>(ids)).stream()
        .sorted(Comparator.comparingInt(Category::sortOrder).thenComparing(Category::name))
        .map(Category::toSummary)
        .toList();
  }

  /** True when every id names an active city. */
  public boolean areActiveCities(Collection<UUID> ids) {
    var distinct = new HashSet<>(ids);
    var found = cities.findAllById(distinct);
    return found.size() == distinct.size() && found.stream().allMatch(City::isActive);
  }

  /** Cities by id, active or not, in display order; unknown ids are left out. */
  public List<CitySummary> cities(Collection<UUID> ids) {
    return cities.findAllById(new HashSet<>(ids)).stream()
        .sorted(Comparator.comparingInt(City::sortOrder).thenComparing(City::name))
        .map(City::toSummary)
        .toList();
  }
}
