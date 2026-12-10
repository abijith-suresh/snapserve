package com.snapserve.media;

import java.io.IOException;
import java.nio.file.Path;

/**
 * Where the bytes of a stored file live. The media table holds the metadata; this holds the
 * content, so the backing store can change (an object store, say) without touching callers.
 */
interface MediaStorage {

  void write(String key, byte[] content) throws IOException;

  /** Where the file for a key is (or would be); callers hold keys only for files they stored. */
  Path locate(String key);

  /** Removes the file. Missing files are ignored. */
  void delete(String key) throws IOException;
}
