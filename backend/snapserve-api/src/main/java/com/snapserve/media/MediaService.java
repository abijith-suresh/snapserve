package com.snapserve.media;

import com.snapserve.shared.exception.ApiException;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Path;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/**
 * Stores uploaded images and serves them back. Other modules keep only the media id. File bytes and
 * database rows change together: a file written by a transaction that rolls back is removed again,
 * and a file whose row is deleted is removed only once that delete has committed.
 */
@Service
public class MediaService {

  /** The most an upload may weigh; the media table enforces the same 5 MiB. */
  public static final int MAX_BYTES = 5 * 1024 * 1024;

  static final String TOO_LARGE = "The image must be 5 MB or smaller";

  private static final Logger log = LoggerFactory.getLogger(MediaService.class);

  private final MediaRepository media;
  private final MediaStorage storage;
  private final ImageSanitizer sanitizer;

  MediaService(MediaRepository media, MediaStorage storage, ImageSanitizer sanitizer) {
    this.media = media;
    this.storage = storage;
    this.sanitizer = sanitizer;
  }

  /** A stored file ready to be sent. */
  public record MediaFile(UUID id, String contentType, long sizeBytes, Path path) {}

  /**
   * Refuses an upload of this many bytes if it is over the limit. Callers check the declared size
   * first, so an oversized body is never read into memory.
   *
   * @throws ApiException 413 when over 5 MB
   */
  public static void requireWithinLimit(long sizeBytes) {
    if (sizeBytes > MAX_BYTES) {
      throw new ApiException(HttpStatus.CONTENT_TOO_LARGE, TOO_LARGE, fileError(TOO_LARGE));
    }
  }

  /** An upload that has been checked and cleaned, ready to store. */
  public static final class PreparedImage {
    private final ImageSanitizer.Clean clean;

    private PreparedImage(ImageSanitizer.Clean clean) {
      this.clean = clean;
    }
  }

  /**
   * Checks and cleans an upload: decoded and re-encoded (see {@link ImageSanitizer}), so metadata
   * such as GPS location is dropped. This is the slow, memory-hungry part, so it takes no
   * transaction and no locks; call it before opening either, then {@link #store}.
   *
   * @throws ApiException 413 when over 5 MB; 400 when empty, not a decodable JPEG, PNG or WebP, or
   *     over 40 megapixels; 503 when the server cannot process it right now
   */
  public PreparedImage prepare(byte[] content) {
    requireWithinLimit(content.length);
    return new PreparedImage(sanitizer.clean(content));
  }

  /**
   * Stores a prepared image owned by {@code ownerAccountId} and returns its id. The stored type is
   * that of the clean copy, whatever the client claimed.
   */
  @Transactional
  public UUID store(UUID ownerAccountId, PreparedImage image) {
    var clean = image.clean;
    var id = UUID.randomUUID();
    var key = id + "." + clean.extension();
    try {
      storage.write(key, clean.content());
    } catch (IOException e) {
      throw new UncheckedIOException("Could not store the uploaded file", e);
    }
    afterRollback(() -> deleteFile(key));
    media.save(new Media(id, ownerAccountId, key, clean.contentType(), clean.content().length));
    return id;
  }

  /** Removes the row now and the file once the surrounding transaction commits. */
  @Transactional
  public void delete(UUID mediaId) {
    media
        .findById(mediaId)
        .ifPresent(found -> {
          media.delete(found);
          afterCommit(() -> deleteFile(found.storageKey()));
        });
  }

  @Transactional(readOnly = true)
  public Optional<MediaFile> find(UUID mediaId) {
    return media
        .findById(mediaId)
        .map(found ->
            new MediaFile(
                found.getId(),
                found.contentType(),
                found.sizeBytes(),
                storage.locate(found.storageKey())));
  }

  /** The URL a browser loads the file from, or null when there is no file. */
  public static String urlFor(UUID mediaId) {
    return mediaId == null ? null : "/api/v1/media/" + mediaId;
  }

  private void deleteFile(String key) {
    try {
      storage.delete(key);
    } catch (IOException | RuntimeException e) {
      // The row is already gone; a leftover file wastes space but harms no one.
      log.warn("Could not remove stored file {}", key, e);
    }
  }

  private static Map<String, String> fileError(String message) {
    return Map.of("file", message);
  }

  private static void afterCommit(Runnable action) {
    if (!TransactionSynchronizationManager.isSynchronizationActive()) {
      action.run();
      return;
    }
    TransactionSynchronizationManager.registerSynchronization(
        new TransactionSynchronization() {
          @Override
          public void afterCommit() {
            action.run();
          }
        });
  }

  private static void afterRollback(Runnable action) {
    if (!TransactionSynchronizationManager.isSynchronizationActive()) {
      return;
    }
    TransactionSynchronizationManager.registerSynchronization(
        new TransactionSynchronization() {
          @Override
          public void afterCompletion(int status) {
            if (status != STATUS_COMMITTED) {
              action.run();
            }
          }
        });
  }
}
