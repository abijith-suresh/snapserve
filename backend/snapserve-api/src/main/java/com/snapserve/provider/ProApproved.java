package com.snapserve.provider;

import java.util.UUID;

/**
 * An admin approved a pro. Published inside the transaction that records it, so listeners that act
 * outside the database should use {@code @TransactionalEventListener}.
 */
public record ProApproved(UUID providerId) {}
