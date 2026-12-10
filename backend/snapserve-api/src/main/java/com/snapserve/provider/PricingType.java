package com.snapserve.provider;

/**
 * How an offering is priced. FIXED has a price and a duration; HOURLY has a rate and a minimum
 * duration, and the customer picks the hours.
 */
public enum PricingType {
  FIXED,
  HOURLY
}
