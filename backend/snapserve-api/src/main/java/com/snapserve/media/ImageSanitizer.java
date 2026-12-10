package com.snapserve.media;

import com.snapserve.shared.exception.ApiException;
import java.awt.RenderingHints;
import java.awt.geom.AffineTransform;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageReader;
import javax.imageio.ImageWriteParam;
import javax.imageio.stream.ImageInputStream;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;

/**
 * Turns an upload into a clean copy: the image is decoded and drawn again, so EXIF (GPS included),
 * comments, embedded profiles and anything appended to the file are gone, and a file that merely
 * starts with an image's signature cannot be decoded and is refused. The copy is a JPEG, or a PNG
 * when the image has transparency, and is scaled down to at most {@value #MAX_EDGE} pixels on its
 * long edge. A phone's EXIF rotation is applied before the metadata is dropped, so photos stay
 * upright. Large images are decoded subsampled, and decodes run a couple at a time, to bound
 * memory; running out of memory anyway is a 503, not a 400.
 */
@Component
class ImageSanitizer {

  static final int MAX_EDGE = 1024;

  /** Decoding costs memory per pixel, so size is checked from the header, before decoding. */
  static final long MAX_PIXELS = 40_000_000L;

  static final long MAX_WEBP_PIXELS = 16_000_000L;

  static final String NOT_AN_IMAGE = "Upload a JPEG, PNG or WebP image";

  private static final Set<String> FORMATS = Set.of("jpeg", "png", "webp");
  private static final float JPEG_QUALITY = 0.85f;

  /** Only a couple of decodes at once, so a few big uploads cannot exhaust the heap together. */
  private static final Semaphore DECODING = new Semaphore(2, true);

  private static final long ACQUIRE_SECONDS = 15;

  /** A re-encoded image and what to store it as. */
  record Clean(byte[] content, String contentType, String extension) {}

  /**
   * @throws ApiException 400 when the content is not a decodable JPEG, PNG or WebP, or exceeds the
   *     pixel limit
   */
  Clean clean(byte[] upload) {
    boolean acquired = false;
    try {
      acquired = DECODING.tryAcquire(ACQUIRE_SECONDS, TimeUnit.SECONDS);
      if (!acquired) {
        throw busy();
      }
      return decode(upload);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      throw busy();
    } catch (OutOfMemoryError e) {
      throw busy();
    } finally {
      if (acquired) {
        DECODING.release();
      }
    }
  }

  private Clean decode(byte[] upload) {
    // Cheap first check on the signature, so obvious non-images never reach a decoder.
    if (ImageType.detect(upload).isEmpty()) {
      throw notAnImage();
    }
    try (ImageInputStream input =
        ImageIO.createImageInputStream(new ByteArrayInputStream(upload))) {
      var readers = ImageIO.getImageReaders(input);
      if (!readers.hasNext()) {
        throw notAnImage();
      }
      ImageReader reader = readers.next();
      try {
        var format = reader.getFormatName().toLowerCase(java.util.Locale.ROOT);
        if (!FORMATS.contains(format)) {
          throw notAnImage();
        }
        reader.setInput(input, true, true);
        long pixels = (long) reader.getWidth(0) * reader.getHeight(0);
        // The WebP reader decodes whole frames whatever subsampling is asked for, so it gets a
        // tighter cap.
        long limit = format.equals("webp") ? MAX_WEBP_PIXELS : MAX_PIXELS;
        if (pixels > limit) {
          var message =
              "The image is too large. Use one under " + (limit / 1_000_000) + " megapixels.";
          throw new ApiException(HttpStatus.BAD_REQUEST, message, Map.of("file", message));
        }
        // Decode at a fraction of the size: a 40 MP image at full size is ~160 MB of pixels. The
        // reader skips pixels while reading, so the full-size raster never exists.
        var param = reader.getDefaultReadParam();
        int step =
            (int)
                Math.max(
                    1,
                    Math.ceil(
                        Math.max(reader.getWidth(0), reader.getHeight(0)) / (2.0 * MAX_EDGE)));
        param.setSourceSubsampling(step, step, 0, 0);
        BufferedImage decoded = reader.read(0, param);
        if (decoded == null) {
          throw notAnImage();
        }
        // Scale first, then rotate: the rotation only ever touches a small image.
        return encode(orient(scale(decoded), exifOrientation(upload)));
      } finally {
        reader.dispose();
      }
    } catch (IOException | RuntimeException e) {
      if (e instanceof ApiException api) {
        throw api;
      }
      if (e.getCause() instanceof OutOfMemoryError) {
        throw busy();
      }
      // Truncated, corrupt, or an image signature followed by something else.
      throw notAnImage();
    }
  }

  private static BufferedImage scale(BufferedImage image) {
    int width = image.getWidth();
    int height = image.getHeight();
    double factor = Math.min(1.0, (double) MAX_EDGE / Math.max(width, height));
    int targetWidth = Math.max(1, (int) Math.round(width * factor));
    int targetHeight = Math.max(1, (int) Math.round(height * factor));
    // Always redraw: it normalises the colour model, and drops whatever the decoder carried.
    var out =
        new BufferedImage(
            targetWidth,
            targetHeight,
            image.getColorModel().hasAlpha()
                ? BufferedImage.TYPE_INT_ARGB
                : BufferedImage.TYPE_INT_RGB);
    var graphics = out.createGraphics();
    try {
      graphics.setRenderingHint(
          RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BICUBIC);
      graphics.setRenderingHint(RenderingHints.KEY_RENDERING, RenderingHints.VALUE_RENDER_QUALITY);
      graphics.drawImage(image, 0, 0, targetWidth, targetHeight, null);
    } finally {
      graphics.dispose();
    }
    return out;
  }

  private static Clean encode(BufferedImage image) throws IOException {
    var bytes = new ByteArrayOutputStream();
    if (image.getColorModel().hasAlpha()) {
      if (!ImageIO.write(image, "png", bytes)) {
        throw new IOException("No PNG writer");
      }
      return new Clean(bytes.toByteArray(), "image/png", "png");
    }
    var writer = ImageIO.getImageWritersByFormatName("jpeg").next();
    try (var output = ImageIO.createImageOutputStream(bytes)) {
      var params = writer.getDefaultWriteParam();
      params.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
      params.setCompressionQuality(JPEG_QUALITY);
      writer.setOutput(output);
      writer.write(null, new IIOImage(image, null, null), params);
    } finally {
      writer.dispose();
    }
    return new Clean(bytes.toByteArray(), "image/jpeg", "jpg");
  }

  /**
   * Rotates or flips the pixels as the EXIF orientation (1 to 8) says; 1 and unknown do nothing.
   */
  static BufferedImage orient(BufferedImage image, int orientation) {
    if (orientation < 2 || orientation > 8) {
      return image;
    }
    int w = image.getWidth();
    int h = image.getHeight();
    boolean swap = orientation >= 5;
    var transform = new AffineTransform();
    switch (orientation) {
      case 2 -> { // mirrored horizontally
        transform.scale(-1, 1);
        transform.translate(-w, 0);
      }
      case 3 -> { // rotated 180
        transform.translate(w, h);
        transform.rotate(Math.PI);
      }
      case 4 -> { // mirrored vertically
        transform.scale(1, -1);
        transform.translate(0, -h);
      }
      case 5 -> { // transposed
        transform.rotate(-Math.PI / 2);
        transform.scale(-1, 1);
      }
      case 6 -> { // rotated 90 clockwise
        transform.translate(h, 0);
        transform.rotate(Math.PI / 2);
      }
      case 7 -> { // transverse
        transform.scale(-1, 1);
        transform.translate(-h, 0);
        transform.translate(0, w);
        transform.rotate(3 * Math.PI / 2);
      }
      default -> { // 8: rotated 90 counter-clockwise
        transform.translate(0, w);
        transform.rotate(3 * Math.PI / 2);
      }
    }
    var out =
        new BufferedImage(
            swap ? h : w,
            swap ? w : h,
            image.getColorModel().hasAlpha()
                ? BufferedImage.TYPE_INT_ARGB
                : BufferedImage.TYPE_INT_RGB);
    var graphics = out.createGraphics();
    try {
      graphics.drawImage(image, transform, null);
    } finally {
      graphics.dispose();
    }
    return out;
  }

  /** The EXIF orientation of a JPEG, or 1 when there is none or it can't be read. */
  static int exifOrientation(byte[] jpeg) {
    if (jpeg.length < 4 || (jpeg[0] & 0xFF) != 0xFF || (jpeg[1] & 0xFF) != 0xD8) {
      return 1;
    }
    int pos = 2;
    while (pos + 4 <= jpeg.length && (jpeg[pos] & 0xFF) == 0xFF) {
      int marker = jpeg[pos + 1] & 0xFF;
      if (marker == 0xDA || marker == 0xD9) {
        break;
      }
      int length = ((jpeg[pos + 2] & 0xFF) << 8) | (jpeg[pos + 3] & 0xFF);
      if (marker == 0xE1 && length >= 16 && pos + 2 + length <= jpeg.length) {
        int start = pos + 4;
        if (jpeg[start] == 'E'
            && jpeg[start + 1] == 'x'
            && jpeg[start + 2] == 'i'
            && jpeg[start + 3] == 'f'
            && jpeg[start + 4] == 0) {
          return tiffOrientation(jpeg, start + 6, pos + 2 + length);
        }
      }
      pos += 2 + length;
    }
    return 1;
  }

  private static int tiffOrientation(byte[] data, int tiff, int end) {
    if (tiff + 8 > end) {
      return 1;
    }
    boolean little = data[tiff] == 'I' && data[tiff + 1] == 'I';
    if (!little && !(data[tiff] == 'M' && data[tiff + 1] == 'M')) {
      return 1;
    }
    long ifd = u32(data, tiff + 4, little);
    long entries = tiff + ifd;
    if (entries + 2 > end) {
      return 1;
    }
    int count = u16(data, (int) entries, little);
    for (int i = 0; i < count; i++) {
      int entry = (int) entries + 2 + i * 12;
      if (entry + 12 > end) {
        return 1;
      }
      if (u16(data, entry, little) == 0x0112) {
        return u16(data, entry + 8, little);
      }
    }
    return 1;
  }

  private static int u16(byte[] data, int at, boolean little) {
    int a = data[at] & 0xFF;
    int b = data[at + 1] & 0xFF;
    return little ? (b << 8) | a : (a << 8) | b;
  }

  private static long u32(byte[] data, int at, boolean little) {
    long low = u16(data, at, little);
    long high = u16(data, at + 2, little);
    return little ? (high << 16) | low : (low << 16) | high;
  }

  private static ApiException busy() {
    return new ApiException(
        HttpStatus.SERVICE_UNAVAILABLE,
        "We couldn’t process that image right now. Try again shortly.");
  }

  private static ApiException notAnImage() {
    return new ApiException(HttpStatus.BAD_REQUEST, NOT_AN_IMAGE, Map.of("file", NOT_AN_IMAGE));
  }
}
