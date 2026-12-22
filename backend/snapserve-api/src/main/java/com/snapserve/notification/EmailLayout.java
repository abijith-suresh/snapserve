package com.snapserve.notification;

import java.nio.charset.StandardCharsets;
import org.springframework.web.util.HtmlUtils;

/**
 * SnapServe's email look: the web app's warm paper, ink and indigo. Tables and inline styles,
 * because mail clients ignore much of CSS.
 */
final class EmailLayout {

  private static final String SIGN_OFF = "SnapServe · Trusted help for your home";

  private EmailLayout() {}

  static String text(Email email) {
    var text = new StringBuilder(email.heading()).append("\n\n");
    email.paragraphs().forEach(paragraph -> text.append(paragraph).append("\n\n"));
    if (email.action() != null) {
      text.append(email.action().label()).append(":\n").append(email.action().url()).append("\n\n");
    }
    if (email.footnote() != null) {
      text.append(email.footnote()).append("\n\n");
    }
    return text.append("-- \n").append(SIGN_OFF).append('\n').toString();
  }

  static String html(Email email) {
    var body = new StringBuilder();
    for (var paragraph : email.paragraphs()) {
      body.append("<p style=\"margin:0 0 16px\">").append(escape(paragraph)).append("</p>");
    }
    if (email.action() != null) {
      var url = escape(email.action().url());
      body.append(
          """
          <p style="margin:24px 0"><a href="%s" style="display:inline-block;background:#3a3fb0;\
          color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:10px">\
          %s</a></p>
          <p style="margin:0 0 16px;color:#6a6358;font-size:13px">Button not working? Copy this \
          link into your browser:<br><a href="%s" style="color:#3a3fb0;word-break:break-all">%s</a></p>
          """
              .formatted(url, escape(email.action().label()), url, url));
    }
    if (email.footnote() != null) {
      body.append("<p style=\"margin:0;color:#6a6358;font-size:13px\">")
          .append(escape(email.footnote()))
          .append("</p>");
    }
    return """
    <!doctype html>
    <html lang="en">
    <head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">\
    <title>%s</title></head>
    <body style="margin:0;padding:0;background:#fbfaf7;color:#22201c;\
    font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;\
    font-size:16px;line-height:1.55">
    <table role="presentation" width="100%%" cellspacing="0" cellpadding="0"><tr>\
    <td align="center" style="padding:32px 16px">
    <table role="presentation" width="100%%" cellspacing="0" cellpadding="0" style="max-width:520px">
    <tr><td style="padding:0 4px 16px;font-weight:700;font-size:20px;color:#3a3fb0">SnapServe</td></tr>
    <tr><td style="background:#ffffff;border:1px solid #e4dfd5;border-radius:14px;padding:28px">
    <h1 style="margin:0 0 16px;font-size:22px;line-height:1.3">%s</h1>
    %s
    </td></tr>
    <tr><td style="padding:16px 4px 0;color:#6a6358;font-size:12px">%s</td></tr>
    </table>
    </td></tr></table>
    </body>
    </html>
    """
        .formatted(escape(email.subject()), escape(email.heading()), body, SIGN_OFF);
  }

  private static String escape(String value) {
    return HtmlUtils.htmlEscape(value, StandardCharsets.UTF_8.name());
  }
}
