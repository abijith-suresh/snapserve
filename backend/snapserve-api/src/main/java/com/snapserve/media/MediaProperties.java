package com.snapserve.media;

import java.nio.file.Path;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Where uploaded files are kept.
 *
 * @param storagePath directory the file-system storage writes into; under Compose it is a named
 *     volume, so photos survive container rebuilds
 */
@ConfigurationProperties(prefix = "app.media")
public record MediaProperties(@DefaultValue("./data/media") Path storagePath) {}
