package com.snapserve.notification.web;

import com.snapserve.account.AccountService;
import com.snapserve.notification.NotificationService;
import com.snapserve.shared.Paging;
import com.snapserve.shared.exception.ApiException;
import com.snapserve.shared.web.ApiProblem;
import com.snapserve.shared.web.OpenApiConfig;
import com.snapserve.shared.web.PageResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.security.SecurityRequirement;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.UUID;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping(path = "/api/v1/notifications", produces = MediaType.APPLICATION_JSON_VALUE)
@Tag(name = "Notifications", description = "The signed-in account's own notifications")
class NotificationController {

  static final int DEFAULT_PAGE_SIZE = 10;
  static final int MAX_PAGE_SIZE = 50;

  private final NotificationService notifications;
  private final AccountService accounts;

  NotificationController(NotificationService notifications, AccountService accounts) {
    this.notifications = notifications;
    this.accounts = accounts;
  }

  @GetMapping
  @Operation(
      operationId = "listMyNotifications",
      summary = "The signed-in account's notifications, newest first",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "200", description = "One page of notifications")
  @ApiResponse(
      responseCode = "400",
      description = "A bad page or size; see fieldErrors",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @SignedInResponses
  PageResponse<NotificationResponse> list(
      @AuthenticationPrincipal Jwt jwt,
      @Parameter(description = "Page number, from 0") @RequestParam(required = false) Integer page,
      @Parameter(description = "Page size, 1 to 50; default 10") @RequestParam(required = false)
          Integer size) {
    var paging = Paging.of(page, size, DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE);
    return PageResponse.from(
        notifications.list(activeAccount(jwt), paging), NotificationResponse::from);
  }

  @GetMapping("/unread-count")
  @Operation(
      operationId = "countUnreadNotifications",
      summary = "How many of the signed-in account's notifications are unread",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "200", description = "The count")
  @SignedInResponses
  UnreadCountResponse unreadCount(@AuthenticationPrincipal Jwt jwt) {
    return new UnreadCountResponse(notifications.unreadCount(activeAccount(jwt)));
  }

  @PostMapping("/{notificationId}/read")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @Operation(
      operationId = "markNotificationRead",
      summary = "Mark one notification read",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "204", description = "It is read")
  @ApiResponse(
      responseCode = "404",
      description = "No such notification of yours",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  @SignedInResponses
  void markRead(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID notificationId) {
    notifications.markRead(activeAccount(jwt), notificationId);
  }

  @PostMapping("/read-all")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  @Operation(
      operationId = "markAllNotificationsRead",
      summary = "Mark every notification read",
      security = @SecurityRequirement(name = OpenApiConfig.BEARER))
  @ApiResponse(responseCode = "204", description = "They are read")
  @SignedInResponses
  void markAllRead(@AuthenticationPrincipal Jwt jwt) {
    notifications.markAllRead(activeAccount(jwt));
  }

  /** The account behind the token, refusing one that is gone or suspended. */
  private UUID activeAccount(Jwt jwt) {
    UUID id;
    try {
      id = UUID.fromString(jwt.getSubject());
    } catch (IllegalArgumentException | NullPointerException e) {
      throw new ApiException(HttpStatus.UNAUTHORIZED, "Authentication is required");
    }
    var standing =
        accounts
            .find(id)
            .orElseThrow(
                () -> new ApiException(HttpStatus.UNAUTHORIZED, "Authentication is required"));
    if (standing.suspended()) {
      throw new ApiException(HttpStatus.FORBIDDEN, "This account is suspended");
    }
    return id;
  }
}
