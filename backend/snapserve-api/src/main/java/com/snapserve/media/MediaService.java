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

  static final String NOT_AN_IMAGE = "Upload a JPEG, PNG or WebP image";
  static final String TOO_LARGE = "The image must be 5 MB or smaller";

  private static final Logger log = LoggerFactory.getLogger(MediaService.class);

  private final MediaRepository media;
  private final MediaStorage storage;

  MediaService(MediaRepository media, MediaStorage storage) {
    this.media = media;
    this.storage = storage;
  }

  /** A stored file ready to be sent. */
  public record MediaFile(UUID id, String contentType, long sizeBytes, Path path) {}

  /**
   * Stores an image owned by {@code ownerAccountId} and returns its id. The type comes from the
   * content itself; whatever name or type the client claimed is ignored.
   *
   * @throws ApiException 413 when over 5 MB; 400 when empty or not a JPEG, PNG or WebP
   */
  @Transactional
  public UUID storeImage(UUID ownerAccountId, byte[] content) {
    if (content.length > MAX_BYTES) {
      throw new ApiException(HttpStatus.CONTENT_TOO_LARGE, TOO_LARGE, fileError(TOO_LARGE));
    }
    var type =
        ImageType.detect(content)
            .orElseThrow(() ->
                new ApiException(HttpStatus.BAD_REQUEST, NOT_AN_IMAGE, fileError(NOT_AN_IMAGE)));
    var id = UUID.randomUUID();
    var key = id + "." + type.extension();
    try {
      storage.write(key, content);
    } catch (IOException e) {
      throw new UncheckedIOException("Could not store the uploaded file", e);
    }
    afterRollback(() -> deleteFile(key));
    media.save(new Media(id, ownerAccountId, key, type.contentType(), content.length));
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
