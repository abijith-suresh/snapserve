package com.snapserve.notification.web;

import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;

@Schema(name = "UnreadCount")
record UnreadCountResponse(@Schema(requiredMode = RequiredMode.REQUIRED) long unread) {}
