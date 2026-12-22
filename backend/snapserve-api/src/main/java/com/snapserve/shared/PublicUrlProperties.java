package com.snapserve.shared;

import java.net.URI;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

/**
 * Where people reach the web app. Links in emails are built from this, never from a request's Host
 * header, which any client can forge.
 *
 * @param url the web app's base URL, such as {@code https://snapserve.example.com}
 */
@ConfigurationProperties(prefix = "app.public")
public record PublicUrlProperties(@DefaultValue("http://localhost:5173") String url) {

  public PublicUrlProperties {
    var uri = URI.create(url.strip());
    var web = "http".equals(uri.getScheme()) || "https".equals(uri.getScheme());
    if (!web || uri.getHost() == null || uri.getQuery() != null || uri.getFragment() != null) {
      throw new IllegalArgumentException(
          "app.public.url must be an http(s) URL without a query or fragment: " + url);
    }
    url = url.strip().replaceAll("/+$", "");
  }

  /** An absolute link to a path of the web app; {@code path} starts with a slash. */
  public String link(String path) {
    return url + path;
  }
}
