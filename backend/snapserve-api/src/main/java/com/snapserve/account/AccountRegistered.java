package com.snapserve.account;

import java.util.UUID;

/**
 * An account was created through sign-up. Published inside the sign-up transaction, so synchronous
 * listeners take part in it: a listener that fails rolls the whole sign-up back. Other modules use
 * it to create their role-specific rows, without the account module depending on them.
 */
public record AccountRegistered(UUID accountId, AccountRole role) {}
