package com.snapserve.account;

/**
 * A customer's saved service address. Bookings copy it into their own columns, so changing it never
 * touches a booking already made.
 *
 * @param line2 optional; null when unused
 */
public record CustomerAddress(String line1, String line2, String city, String postalCode) {}
