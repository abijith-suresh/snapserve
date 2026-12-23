package com.snapserve.provider;

import java.util.UUID;

/** An admin sent a pro's profile back. Published like {@link ProApproved}. */
public record ProSentBack(UUID providerId, String reason) {}
