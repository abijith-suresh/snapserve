package com.snapserve.shared;

import com.snapserve.shared.exception.ApiException;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import org.springframework.http.HttpStatus;

/**
 * Which page of a list to read: numbered from 0, with a size capped per endpoint.
 *
 * @param page the page number, from 0
 * @param size items per page
 */
public record Paging(int page, int size) {

  static final int MAX_PAGE = 10_000;

  /**
   * @throws ApiException 400 with field errors on {@code page} or {@code size} when out of range
   */
  public static Paging of(Integer page, Integer size, int defaultSize, int maxSize) {
    var resolvedPage = page == null ? 0 : page;
    var resolvedSize = size == null ? defaultSize : size;
    Map<String, String> errors = new LinkedHashMap<>();
    if (resolvedPage < 0 || resolvedPage > MAX_PAGE) {
      errors.put("page", "Use a page number from 0 to " + MAX_PAGE);
    }
    if (resolvedSize < 1 || resolvedSize > maxSize) {
      errors.put("size", "Use a page size from 1 to " + maxSize);
    }
    if (!errors.isEmpty()) {
      throw new ApiException(HttpStatus.BAD_REQUEST, "Request validation failed", errors);
    }
    return new Paging(resolvedPage, resolvedSize);
  }

  public long offset() {
    return (long) page * size;
  }

  public <T> Page<T> page(List<T> items, long totalItems) {
    return new Page<>(items, page, size, totalItems, (int) ((totalItems + size - 1) / size));
  }

  /** One page of results, with what a client needs to draw pagination. */
  public record Page<T>(List<T> items, int page, int size, long totalItems, int totalPages) {}
}
