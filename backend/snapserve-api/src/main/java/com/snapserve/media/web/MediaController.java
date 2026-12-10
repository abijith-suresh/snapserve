package com.snapserve.media.web;

import com.snapserve.media.MediaService;
import com.snapserve.shared.exception.ApiException;
import com.snapserve.shared.web.ApiProblem;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.Duration;
import java.util.UUID;
import org.springframework.core.io.FileSystemResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.request.WebRequest;

/**
 * Public, so a plain {@code <img>} can load a photo. Ids are random UUIDs and a replaced photo gets
 * a new id, so a file never changes under its URL and may be cached for good.
 */
@RestController
@RequestMapping("/api/v1/media")
@Tag(name = "Media", description = "Uploaded images")
class MediaController {

  private final MediaService media;

  MediaController(MediaService media) {
    this.media = media;
  }

  @GetMapping("/{mediaId}")
  @Operation(
      operationId = "getMedia",
      summary = "An uploaded image",
      description = "Cacheable for a year: a file never changes under its id.")
  @ApiResponse(
      responseCode = "200",
      description = "The image",
      content =
          @Content(mediaType = "image/*", schema = @Schema(type = "string", format = "binary")))
  @ApiResponse(responseCode = "304", description = "Unchanged since the ETag you sent")
  @ApiResponse(
      responseCode = "404",
      description = "No such file",
      content =
          @Content(
              mediaType = ApiProblem.MEDIA_TYPE,
              schema = @Schema(implementation = ApiProblem.class)))
  ResponseEntity<Resource> get(@PathVariable UUID mediaId, WebRequest request) {
    var file =
        media
            .find(mediaId)
            .filter(found -> found.path().toFile().isFile())
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "File not found"));
    var etag = "\"" + file.id() + "\"";
    if (request.checkNotModified(etag)) {
      return null;
    }
    return ResponseEntity.ok()
        .contentType(MediaType.parseMediaType(file.contentType()))
        .contentLength(file.sizeBytes())
        .eTag(etag)
        .cacheControl(CacheControl.maxAge(Duration.ofDays(365)).cachePublic().immutable())
        .header("X-Content-Type-Options", "nosniff")
        // Belt and braces: even if an image were opened as a page, nothing in it may run or load.
        .header("Content-Security-Policy", "default-src 'none'; sandbox")
        .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.inline().build().toString())
        .body(new FileSystemResource(file.path()));
  }
}
