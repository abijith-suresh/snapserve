package com.snapserve.provider;

import java.math.BigDecimal;
import java.util.UUID;

/** Every editable field of an offering, as one value: what is validated and then stored. */
record OfferingState(
    UUID categoryId,
    String title,
    String description,
    PricingType pricingType,
    BigDecimal price,
    Integer durationMinutes,
    Integer minimumDurationMinutes,
    boolean active) {}
