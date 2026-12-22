package com.snapserve.catalog;

import com.snapserve.shared.exception.ApiException;
import java.text.Normalizer;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * How an admin manages categories and cities. Nothing is ever deleted: a deactivated entry stops
 * being offered, and everything that already refers to it keeps working.
 *
 * <p>Every write first takes a transaction-long advisory lock for its list, so changes to one list
 * run one after the other. That keeps names and slugs unique and a reorder whole, however many
 * admins are editing.
 */
@Service
public class CatalogAdminService {

  public static final int NAME_MAX = 80;
  public static final int DESCRIPTION_MAX = 200;
  public static final int STATE_MAX = 80;
  private static final int SLUG_MAX = 64;
  private static final int ORDER_STEP = 10;

  static final String STALE_ORDER =
      "The list changed while you were reordering it. Check the new list and try again.";

  private final CategoryRepository categories;
  private final CityRepository cities;
  private final JdbcClient jdbc;

  CatalogAdminService(CategoryRepository categories, CityRepository cities, JdbcClient jdbc) {
    this.categories = categories;
    this.cities = cities;
    this.jdbc = jdbc;
  }

  /** Every category, inactive ones too, in display order. */
  @Transactional(readOnly = true)
  public List<CategorySummary> categories() {
    return categories.findAllByOrderBySortOrderAscNameAsc().stream()
        .map(Category::toSummary)
        .toList();
  }

  /** Every city, inactive ones too, in display order. */
  @Transactional(readOnly = true)
  public List<CityEntry> cities() {
    return cities.findAllByOrderBySortOrderAscNameAsc().stream().map(City::toEntry).toList();
  }

  /**
   * Adds an active category at the end of the list. Its slug is made from the name once and never
   * changes, so links and booking snapshots stay valid.
   *
   * @throws ApiException 400 for a blank or over-long field; 409 with a field error on {@code name}
   *     when the name is taken, ignoring case
   */
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public CategorySummary createCategory(String name, String description) {
    lock("categories");
    var errors = new LinkedHashMap<String, String>();
    var cleanName = name(name, errors);
    var cleanDescription = optional(description, "description", DESCRIPTION_MAX, errors);
    check(errors);
    var existing = categories.findAll();
    requireFreeName("category", cleanName, null, existing, Category::id, Category::name);
    var slug =
        slug(
            cleanName,
            "category",
            existing.stream().map(Category::slug).collect(Collectors.toSet()));
    var order = existing.stream().mapToInt(Category::sortOrder).max().orElse(0) + ORDER_STEP;
    return categories
        .save(new Category(UUID.randomUUID(), slug, cleanName, cleanDescription, order))
        .toSummary();
  }

  /**
   * Changes what is given; null leaves a field as it is, and a blank description clears it.
   *
   * @throws ApiException 404 for no such category, else as {@link #createCategory}
   */
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public CategorySummary updateCategory(UUID id, String name, String description, Boolean active) {
    lock("categories");
    var category =
        categories
            .findById(id)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "There is no such category"));
    var errors = new LinkedHashMap<String, String>();
    var cleanName = name == null ? category.name() : name(name, errors);
    var cleanDescription =
        description == null
            ? category.description()
            : optional(description, "description", DESCRIPTION_MAX, errors);
    check(errors);
    if (name != null) {
      requireFreeName(
          "category", cleanName, id, categories.findAll(), Category::id, Category::name);
    }
    category.change(cleanName, cleanDescription, active == null ? category.isActive() : active);
    return category.toSummary();
  }

  /**
   * Sets the display order from the full list of category ids.
   *
   * @throws ApiException 409 unless {@code ids} names every category exactly once
   */
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public void reorderCategories(List<UUID> ids) {
    lock("categories");
    reorder(ids, categories.findAll(), Category::id, Category::moveTo);
  }

  /** As {@link #createCategory}, for a city. */
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public CityEntry createCity(String name, String state) {
    lock("cities");
    var errors = new LinkedHashMap<String, String>();
    var cleanName = name(name, errors);
    var cleanState = optional(state, "state", STATE_MAX, errors);
    check(errors);
    var existing = cities.findAll();
    requireFreeName("city", cleanName, null, existing, City::id, City::name);
    var slug =
        slug(cleanName, "city", existing.stream().map(City::slug).collect(Collectors.toSet()));
    var order = existing.stream().mapToInt(City::sortOrder).max().orElse(0) + ORDER_STEP;
    return cities.save(new City(UUID.randomUUID(), slug, cleanName, cleanState, order)).toEntry();
  }

  /** As {@link #updateCategory}, for a city. */
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public CityEntry updateCity(UUID id, String name, String state, Boolean active) {
    lock("cities");
    var city =
        cities
            .findById(id)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "There is no such city"));
    var errors = new LinkedHashMap<String, String>();
    var cleanName = name == null ? city.name() : name(name, errors);
    var cleanState = state == null ? city.state() : optional(state, "state", STATE_MAX, errors);
    check(errors);
    if (name != null) {
      requireFreeName("city", cleanName, id, cities.findAll(), City::id, City::name);
    }
    city.change(cleanName, cleanState, active == null ? city.isActive() : active);
    return city.toEntry();
  }

  /** As {@link #reorderCategories}, for cities. */
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public void reorderCities(List<UUID> ids) {
    lock("cities");
    reorder(ids, cities.findAll(), City::id, City::moveTo);
  }

  private void lock(String list) {
    jdbc.sql("SELECT pg_advisory_xact_lock(hashtext(:key))")
        .param("key", "snapserve.catalog." + list)
        .query((rs, n) -> list)
        .single();
  }

  private interface Mover<T> {
    void move(T entry, int sortOrder);
  }

  private static <T> void reorder(
      List<UUID> ids, List<T> entries, Function<T, UUID> id, Mover<T> mover) {
    Map<UUID, T> byId = entries.stream().collect(Collectors.toMap(id, Function.identity()));
    if (ids.size() != byId.size()
        || new HashSet<>(ids).size() != ids.size()
        || !byId.keySet().containsAll(ids)) {
      throw new ApiException(HttpStatus.CONFLICT, STALE_ORDER);
    }
    for (int i = 0; i < ids.size(); i++) {
      mover.move(byId.get(ids.get(i)), (i + 1) * ORDER_STEP);
    }
  }

  private static <T> void requireFreeName(
      String kind,
      String name,
      UUID ownId,
      List<T> entries,
      Function<T, UUID> id,
      Function<T, String> nameOf) {
    var taken =
        entries.stream()
            .anyMatch(entry ->
                !id.apply(entry).equals(ownId) && nameOf.apply(entry).equalsIgnoreCase(name));
    if (taken) {
      var message = "A " + kind + " with this name already exists";
      throw new ApiException(HttpStatus.CONFLICT, message, Map.of("name", message));
    }
  }

  private static String name(String value, Map<String, String> errors) {
    var clean = value == null ? "" : value.strip().replaceAll("\\s+", " ");
    if (clean.isEmpty()) {
      errors.put("name", "Enter a name");
    } else if (clean.length() > NAME_MAX) {
      errors.put("name", "Use at most " + NAME_MAX + " characters");
    }
    return clean;
  }

  private static String optional(String value, String field, int max, Map<String, String> errors) {
    var clean = value == null || value.isBlank() ? null : value.strip();
    if (clean != null && clean.length() > max) {
      errors.put(field, "Use at most " + max + " characters");
    }
    return clean;
  }

  private static void check(Map<String, String> errors) {
    if (!errors.isEmpty()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Request validation failed", errors);
    }
  }

  /** "Pest control" becomes {@code pest-control}; a taken or empty result gets a number. */
  static String slug(String name, String fallback, Set<String> taken) {
    var base =
        Normalizer.normalize(name, Normalizer.Form.NFD)
            .replaceAll("\\p{M}", "")
            .toLowerCase(Locale.ROOT)
            .replaceAll("[^a-z0-9]+", "-");
    // Leave room for the number.
    base = trimHyphens(base.substring(0, Math.min(base.length(), SLUG_MAX - 4)));
    if (base.isEmpty()) {
      base = fallback;
    }
    var slug = base;
    for (int i = 2; taken.contains(slug); i++) {
      slug = base + "-" + i;
    }
    return slug;
  }

  private static String trimHyphens(String value) {
    return value.replaceAll("^-+|-+$", "");
  }
}
