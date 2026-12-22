package com.snapserve.notification;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Outgoing mail settings; the SMTP server itself is {@code spring.mail.*}.
 *
 * @param from the sender, a bare address or {@code Name <address>}
 */
@ConfigurationProperties(prefix = "app.mail")
public record MailProperties(@DefaultValue("SnapServe <no-reply@snapserve.local>") String from) {}
