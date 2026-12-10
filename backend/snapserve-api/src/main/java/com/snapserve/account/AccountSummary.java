package com.snapserve.account;

import java.time.Instant;
import java.util.UUID;

/** What other modules and the web layer may know about an account. */
public record AccountSummary(
    UUID id, String email, String displayName, AccountRole role, Instant createdAt) {}
