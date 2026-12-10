package com.snapserve.provider;

/**
 * How search orders pros. Every order ends with the name and then the id, so paging is stable.
 *
 * <ul>
 *   <li>{@code RECOMMENDED}: Verified first, then a rating that is pulled toward 4 stars until a
 *       pro has a few reviews, so one 5-star review doesn't outrank fifty 4.8s.
 *   <li>{@code RATING}: highest average first; pros with no reviews last.
 *   <li>{@code REVIEWS}: most reviews first.
 *   <li>{@code PRICE_LOW} and {@code PRICE_HIGH}: by the pro's lowest price, within the chosen
 *       category when there is one.
 * </ul>
 */
public enum ProviderSort {
  RECOMMENDED,
  RATING,
  REVIEWS,
  PRICE_LOW,
  PRICE_HIGH
}
