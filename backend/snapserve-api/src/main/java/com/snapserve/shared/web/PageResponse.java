package com.snapserve.shared.web;

import com.snapserve.shared.Paging;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import java.util.List;
import java.util.function.Function;

/**
 * The page envelope every list endpoint answers with. Pages are numbered from 0; {@code totalPages}
 * is 0 when there are no items, and a page past the end comes back empty with the real totals.
 */
public record PageResponse<T>(
    @Schema(requiredMode = RequiredMode.REQUIRED, description = "This page's items") List<T> items,
    @Schema(
            requiredMode = RequiredMode.REQUIRED,
            description = "Page number, from 0",
            example = "0")
        int page,
    @Schema(
            requiredMode = RequiredMode.REQUIRED,
            description = "Page size asked for",
            example = "12")
        int size,
    @Schema(requiredMode = RequiredMode.REQUIRED, description = "Items across every page")
        long totalItems,
    @Schema(requiredMode = RequiredMode.REQUIRED, description = "Number of pages") int totalPages) {

  public static <S, T> PageResponse<T> from(Paging.Page<S> page, Function<S, T> mapper) {
    return new PageResponse<>(
        page.items().stream().map(mapper).toList(),
        page.page(),
        page.size(),
        page.totalItems(),
        page.totalPages());
  }
}
