package com.snapserve.support;

import com.icegreen.greenmail.util.GreenMail;
import com.icegreen.greenmail.util.ServerSetupTest;
import jakarta.mail.Address;
import jakarta.mail.BodyPart;
import jakarta.mail.MessagingException;
import jakarta.mail.Multipart;
import jakarta.mail.Part;
import jakarta.mail.internet.MimeMessage;
import java.io.IOException;
import java.util.Arrays;
import java.util.List;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.test.context.DynamicPropertyRegistrar;

/**
 * An in-process SMTP server that keeps what the app sends. One per test JVM, on a free port; tests
 * pick their mail out by recipient, so they need not clear it.
 */
@TestConfiguration(proxyBeanMethods = false)
public class TestMail {

  private static final GreenMail SERVER = start();

  private static GreenMail start() {
    var server = new GreenMail(ServerSetupTest.SMTP.dynamicPort());
    server.start();
    return server;
  }

  @Bean
  DynamicPropertyRegistrar mailProperties() {
    return registry -> {
      registry.add("spring.mail.host", () -> "127.0.0.1");
      registry.add("spring.mail.port", () -> SERVER.getSmtp().getPort());
    };
  }

  /** The messages received so far for {@code address}. */
  public static List<MimeMessage> to(String address) {
    return Arrays.stream(SERVER.getReceivedMessages())
        .filter(message -> recipients(message).contains(address))
        .toList();
  }

  /** Waits until {@code address} has received {@code count} messages, and returns the latest. */
  public static MimeMessage await(String address, int count) throws InterruptedException {
    var deadline = System.nanoTime() + 15_000_000_000L;
    while (to(address).size() < count) {
      if (System.nanoTime() > deadline) {
        throw new AssertionError(
            "Expected " + count + " emails, got " + to(address).size() + " for " + address);
      }
      Thread.sleep(20);
    }
    return to(address).getLast();
  }

  /** The decoded content of the first part with this MIME type, such as {@code text/html}. */
  public static String part(Part message, String mimeType) throws MessagingException, IOException {
    if (message.isMimeType(mimeType)) {
      return (String) message.getContent();
    }
    if (message.getContent() instanceof Multipart parts) {
      for (int i = 0; i < parts.getCount(); i++) {
        BodyPart child = parts.getBodyPart(i);
        var found = part(child, mimeType);
        if (found != null) {
          return found;
        }
      }
    }
    return null;
  }

  private static List<String> recipients(MimeMessage message) {
    try {
      return Arrays.stream(message.getAllRecipients()).map(Address::toString).toList();
    } catch (MessagingException e) {
      throw new IllegalStateException(e);
    }
  }
}
