package com.snapserve.notification.web;

import com.snapserve.notification.NotificationService;
import com.snapserve.notification.NotificationType;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import java.time.Instant;
import java.util.UUID;

/** One notification, as its recipient sees it. */
@Schema(name = "Notification")
record NotificationResponse(
    @Schema(requiredMode = RequiredMode.REQUIRED) UUID id,
    @Schema(requiredMode = RequiredMode.REQUIRED) NotificationType type,
    @Schema(nullable = true, description = "The booking it is about") UUID bookingId,
    @Schema(requiredMode = RequiredMode.REQUIRED) String title,
    @Schema(nullable = true) String body,
    @Schema(requiredMode = RequiredMode.REQUIRED) boolean read,
    @Schema(requiredMode = RequiredMode.REQUIRED) Instant createdAt) {

  static NotificationResponse from(NotificationService.View view) {
    return new NotificationResponse(
        view.id(),
        view.type(),
        view.bookingId(),
        view.title(),
        view.body(),
        view.read(),
        view.createdAt());
  }
}
