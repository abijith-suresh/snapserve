package com.snapserve.account;

/** An account has exactly one role. ADMIN accounts are never created through sign-up. */
public enum AccountRole {
  CUSTOMER,
  PROVIDER,
  ADMIN
}
