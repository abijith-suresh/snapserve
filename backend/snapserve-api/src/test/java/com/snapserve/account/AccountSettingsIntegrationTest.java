package com.snapserve.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.nullValue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.head;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import com.snapserve.media.MediaProperties;
import com.snapserve.support.PostgresTestConfig;
import com.snapserve.support.TestAccounts;
import com.snapserve.support.TestAccounts.SignedIn;
import jakarta.servlet.http.Cookie;
import java.awt.Color;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.util.Arrays;
import java.util.UUID;
import java.util.regex.Pattern;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;

/** Editing the signed-in account over HTTP: contact details, photo and password. */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(PostgresTestConfig.class)
class AccountSettingsIntegrationTest {

  private static final String PROBLEM_JSON = "application/problem+json";
  private static final String COOKIE = "snapserve_refresh";
  private static final Pattern COOKIE_VALUE = Pattern.compile(COOKIE + "=([^;]*)");

  /** Real images: uploads are decoded, so signature bytes alone no longer pass. */
  private static final byte[] PNG = render("png", BufferedImage.TYPE_INT_RGB);

  private static final byte[] JPEG = render("jpg", BufferedImage.TYPE_INT_RGB);
  private static final byte[] WEBP = resource("photo.webp");
  private static final byte[] ALPHA_PNG = resource("alpha.png");
  private static final byte[] GPS_JPEG = resource("gps-rotated.jpg");

  @Autowired MockMvc mockMvc;
  @Autowired JdbcTemplate jdbc;
  @Autowired MediaProperties mediaProperties;

  @Nested
  class Address {

    @Test
    void aCustomerSavesAndReplacesTheirAddress() throws Exception {
      var customer = TestAccounts.customer(mockMvc);

      saveAddress(customer, "  12, 1st Main Road ", "  ", "kochi", " 682001 ")
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.line1").value("12, 1st Main Road"))
          .andExpect(jsonPath("$.line2").value(nullValue()))
          .andExpect(jsonPath("$.city").value("Kochi"))
          .andExpect(jsonPath("$.postalCode").value("682001"));
      saveAddress(customer, "Flat 4B", "Near the metro", "chennai", "600001")
          .andExpect(status().isOk());

      mockMvc
          .perform(get("/api/v1/me/address").header(HttpHeaders.AUTHORIZATION, customer.bearer()))
          .andExpect(jsonPath("$.line1").value("Flat 4B"))
          .andExpect(jsonPath("$.line2").value("Near the metro"))
          .andExpect(jsonPath("$.city").value("Chennai"));
    }

    @Test
    void anInvalidAddressSavesNothing() throws Exception {
      var customer = TestAccounts.customer(mockMvc);

      saveAddress(customer, " ", "", "kochi", "12")
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.fieldErrors.line1").exists())
          .andExpect(jsonPath("$.fieldErrors.postalCode").value("Enter a 6-digit PIN code"));
      saveAddress(customer, "Flat 4B", "", "atlantis", "682001")
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.fieldErrors.citySlug").value("Choose from the listed cities"));

      mockMvc
          .perform(get("/api/v1/me/address").header(HttpHeaders.AUTHORIZATION, customer.bearer()))
          .andExpect(jsonPath("$.line1").value(nullValue()));
    }

    @Test
    void onlyASignedInCustomerMaySaveOne() throws Exception {
      var pro = TestAccounts.pro(mockMvc, "Ravi Kumar");

      saveAddress(pro, "Flat 4B", "", "kochi", "682001").andExpect(status().isForbidden());
      mockMvc
          .perform(put("/api/v1/me/address").contentType(MediaType.APPLICATION_JSON).content("{}"))
          .andExpect(status().isUnauthorized());
    }

    private ResultActions saveAddress(
        SignedIn who, String line1, String line2, String citySlug, String postalCode)
        throws Exception {
      return mockMvc.perform(
          put("/api/v1/me/address")
              .header(HttpHeaders.AUTHORIZATION, who.bearer())
              .contentType(MediaType.APPLICATION_JSON)
              .content(
                  """
                  {"line1": "%s", "line2": "%s", "citySlug": "%s", "postalCode": "%s"}
                  """
                      .formatted(line1, line2, citySlug, postalCode)));
    }
  }

  @Nested
  class Contact {

    @Test
    void aCustomerEditsNameAndPhoneAndClearsThePhone() throws Exception {
      var customer = TestAccounts.customer(mockMvc);

      updateMe(customer, "  Asha R. Rao ", "+91 98765 43210")
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.displayName").value("Asha R. Rao"))
          .andExpect(jsonPath("$.phone").value("+91 98765 43210"));
      me(customer).andExpect(jsonPath("$.phone").value("+91 98765 43210"));

      updateMe(customer, "Asha Rao", "")
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.phone").value(nullValue()));
    }

    @Test
    void invalidInputIsAProblemWithFieldErrors() throws Exception {
      var customer = TestAccounts.customer(mockMvc);

      updateMe(customer, " ", "abc")
          .andExpect(status().isBadRequest())
          .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON))
          .andExpect(jsonPath("$.fieldErrors.displayName").value("Enter your name"))
          .andExpect(
              jsonPath("$.fieldErrors.phone")
                  .value("Enter a valid phone number, like +91 98765 43210"));
    }

    @Test
    void aPhoneNumberHasSevenToFifteenDigits() throws Exception {
      var customer = TestAccounts.customer(mockMvc);

      updateMe(customer, "Asha Rao", "123456").andExpect(status().isBadRequest());
      updateMe(customer, "Asha Rao", "+91 98765 43210 12345").andExpect(status().isBadRequest());
      updateMe(customer, "Asha Rao", "1234567").andExpect(status().isOk());
      updateMe(customer, "Asha Rao", "+123456789012345").andExpect(status().isOk());
    }

    @Test
    void thePhoneMustBeSentEvenIfItIsNull() throws Exception {
      var customer = TestAccounts.customer(mockMvc);
      updateMe(customer, "Asha Rao", "+91 98765 43210").andExpect(status().isOk());

      mockMvc
          .perform(
              put("/api/v1/me")
                  .header(HttpHeaders.AUTHORIZATION, customer.bearer())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content("{\"displayName\": \"Asha Rao\"}"))
          .andExpect(status().isBadRequest())
          .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON))
          .andExpect(jsonPath("$.fieldErrors.phone").isNotEmpty());
      me(customer).andExpect(jsonPath("$.phone").value("+91 98765 43210"));

      mockMvc
          .perform(
              put("/api/v1/me")
                  .header(HttpHeaders.AUTHORIZATION, customer.bearer())
                  .contentType(MediaType.APPLICATION_JSON)
                  .content("{\"displayName\": \"Asha Rao\", \"phone\": null}"))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.phone").value(nullValue()));
    }

    @Test
    void aProCannotRemoveTheirPhone() throws Exception {
      var pro = TestAccounts.pro(mockMvc, "Ravi Kumar");

      updateMe(pro, "Ravi Kumar", "")
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.fieldErrors.phone").value("Pros need a phone number"));
    }

    @Test
    void requiresSignIn() throws Exception {
      mockMvc
          .perform(
              put("/api/v1/me")
                  .contentType(MediaType.APPLICATION_JSON)
                  .content("{\"displayName\": \"X\"}"))
          .andExpect(status().isUnauthorized());
    }
  }

  @Nested
  class Photo {

    @Test
    void anUploadIsStoredServedAndShownOnTheAccount() throws Exception {
      var customer = TestAccounts.customer(mockMvc);

      var url = upload(customer, "me.png", PNG).andExpect(status().isOk()).andReturn();
      String photoUrl = JsonPath.read(body(url), "$.photoUrl");
      assertThat(photoUrl).startsWith("/api/v1/media/");
      me(customer).andExpect(jsonPath("$.photoUrl").value(photoUrl));

      // Public, typed by content, and cacheable for good: the id changes when the photo does.
      mockMvc
          .perform(get(photoUrl))
          .andExpect(status().isOk())
          .andExpect(content().contentType("image/jpeg"))
          .andExpect(header().string("X-Content-Type-Options", "nosniff"))
          .andExpect(header().string("Content-Security-Policy", "default-src 'none'; sandbox"))
          .andExpect(
              header().string(HttpHeaders.CACHE_CONTROL, "max-age=31536000, public, immutable"))
          .andExpect(header().exists(HttpHeaders.ETAG));
      mockMvc.perform(head(photoUrl)).andExpect(status().isOk());
      var etag =
          mockMvc.perform(get(photoUrl)).andReturn().getResponse().getHeader(HttpHeaders.ETAG);
      mockMvc
          .perform(get(photoUrl).header(HttpHeaders.IF_NONE_MATCH, etag))
          .andExpect(status().isNotModified());
    }

    @Test
    void theStoredTypeIsThatOfTheCleanCopyNotTheDeclaredNameOrType() throws Exception {
      var customer = TestAccounts.customer(mockMvc);

      // JPEG content declared as a PNG; a WebP named .gif; a transparent PNG keeps its alpha.
      var jpeg = photoUrlOf(upload(customer, "x.png", JPEG).andExpect(status().isOk()));
      mockMvc.perform(get(jpeg)).andExpect(content().contentType("image/jpeg"));

      var webp = photoUrlOf(upload(customer, "x.gif", WEBP).andExpect(status().isOk()));
      mockMvc.perform(get(webp)).andExpect(content().contentType("image/jpeg"));

      var alpha = photoUrlOf(upload(customer, "a.jpg", ALPHA_PNG).andExpect(status().isOk()));
      mockMvc.perform(get(alpha)).andExpect(content().contentType("image/png"));
      assertThat(
              jdbc.queryForObject(
                  "SELECT content_type FROM media WHERE id = ?::uuid",
                  String.class,
                  alpha.substring(alpha.lastIndexOf('/') + 1)))
          .isEqualTo("image/png");
    }

    @Test
    void metadataIsStrippedAndThePhotoStaysUpright() throws Exception {
      var customer = TestAccounts.customer(mockMvc);
      // The fixture carries GPS coordinates, a camera make and an EXIF rotation of 90 degrees.
      assertThat(new String(GPS_JPEG, StandardCharsets.ISO_8859_1)).contains("Exif", "SecretCam");

      var url = photoUrlOf(upload(customer, "gps.jpg", GPS_JPEG).andExpect(status().isOk()));

      var stored = mockMvc.perform(get(url)).andReturn().getResponse().getContentAsByteArray();
      var text = new String(stored, StandardCharsets.ISO_8859_1);
      assertThat(text).doesNotContain("Exif", "SecretCam", "GPS");
      assertThat(stored).startsWith((byte) 0xFF, (byte) 0xD8);
      var image = ImageIO.read(new ByteArrayInputStream(stored));
      // 40x20 landscape with orientation 6 comes back 20x40, rotated into place.
      assertThat(image.getWidth()).isEqualTo(20);
      assertThat(image.getHeight()).isEqualTo(40);
      // The fixture is blue on the left, red on the right; turned 90 degrees clockwise that is
      // blue on top, red below.
      assertThat(new Color(image.getRGB(10, 5)).getBlue()).isGreaterThan(150);
      assertThat(new Color(image.getRGB(10, 5)).getRed()).isLessThan(90);
      assertThat(new Color(image.getRGB(10, 35)).getRed()).isGreaterThan(150);
      assertThat(new Color(image.getRGB(10, 35)).getBlue()).isLessThan(90);
    }

    @Test
    void largeImagesAreScaledDownToAThousandPixels() throws Exception {
      var customer = TestAccounts.customer(mockMvc);

      var url =
          photoUrlOf(upload(customer, "w.jpg", resource("wide.jpg")).andExpect(status().isOk()));

      var image =
          ImageIO.read(
              new ByteArrayInputStream(
                  mockMvc.perform(get(url)).andReturn().getResponse().getContentAsByteArray()));
      assertThat(image.getWidth()).isEqualTo(1024);
      assertThat(image.getHeight()).isEqualTo(512);
    }

    @Test
    void aLargeImageUnderTheLimitIsDecodedSubsampledAndComesBackBounded() throws Exception {
      var customer = TestAccounts.customer(mockMvc);

      // 9000 x 4500 = 40.5 MP is over the cap; this one is 8000 x 4500 = 36 MP, a ~144 MB raster
      // if decoded at full size.
      var url =
          photoUrlOf(
              upload(customer, "large.jpg", resource("large.jpg")).andExpect(status().isOk()));

      var image =
          ImageIO.read(
              new ByteArrayInputStream(
                  mockMvc.perform(get(url)).andReturn().getResponse().getContentAsByteArray()));
      assertThat(image.getWidth()).isEqualTo(1024);
      assertThat(image.getHeight()).isEqualTo(576);
    }

    @Test
    void aWebpHasATighterPixelCapBecauseItsDecoderIgnoresSubsampling() throws Exception {
      var customer = TestAccounts.customer(mockMvc);

      // 5000 x 4000 = 20 MP: fine for a JPEG or PNG, over the 16 MP WebP cap.
      upload(customer, "big.webp", resource("huge.webp"))
          .andExpect(status().isBadRequest())
          .andExpect(
              jsonPath("$.fieldErrors.file")
                  .value("The image is too large. Use one under 16 megapixels."));
    }

    @Test
    void somethingThatIsNotAnImageIsRejectedWhateverItIsCalled() throws Exception {
      var customer = TestAccounts.customer(mockMvc);

      var script = "<?php echo 'hi'; ?>".getBytes(StandardCharsets.UTF_8);
      upload(customer, "photo.png", script)
          .andExpect(status().isBadRequest())
          .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON))
          .andExpect(jsonPath("$.fieldErrors.file").value("Upload a JPEG, PNG or WebP image"));
      // Valid signatures with nothing decodable behind them, including a JPEG-signature polyglot.
      var polyglot = concat(bytes(0xFF, 0xD8, 0xFF), "<html><script>alert(1)</script></html>");
      upload(customer, "evil.jpg", polyglot).andExpect(status().isBadRequest());
      upload(
              customer,
              "evil.png",
              concat(bytes(0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A), "<html>"))
          .andExpect(status().isBadRequest());
      // A RIFF file that is not WebP, and a truncated signature.
      upload(customer, "a.webp", bytes('R', 'I', 'F', 'F', 0, 0, 0, 0, 'W', 'A', 'V', 'E'))
          .andExpect(status().isBadRequest());
      upload(customer, "a.png", bytes(0x89, 'P', 'N')).andExpect(status().isBadRequest());
      // A real image cut short.
      upload(customer, "cut.jpg", Arrays.copyOf(JPEG, JPEG.length / 2))
          .andExpect(status().isBadRequest());
      upload(customer, "empty.png", new byte[0]).andExpect(status().isBadRequest());

      me(customer).andExpect(jsonPath("$.photoUrl").value(nullValue()));
      assertThat(count("media", customer)).isZero();
    }

    @Test
    void anImageWithTooManyPixelsIsRefusedBeforeItIsDecoded() throws Exception {
      var customer = TestAccounts.customer(mockMvc);

      // 8000 x 6000 = 48 megapixels in about 46 KB: small to upload, huge to decode.
      upload(customer, "bomb.png", resource("huge.png"))
          .andExpect(status().isBadRequest())
          .andExpect(
              jsonPath("$.fieldErrors.file")
                  .value("The image is too large. Use one under 40 megapixels."));
      assertThat(count("media", customer)).isZero();
    }

    @Test
    void aMissingFilePartIsAProblem() throws Exception {
      var customer = TestAccounts.customer(mockMvc);

      mockMvc
          .perform(
              multipart(HttpMethodPut(), "/api/v1/me/photo")
                  .header(HttpHeaders.AUTHORIZATION, customer.bearer()))
          .andExpect(status().isBadRequest())
          .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON));
    }

    @Test
    void anOversizedImageIsRejectedAndTheExactLimitAccepted() throws Exception {
      var customer = TestAccounts.customer(mockMvc);

      var tooBig = Arrays.copyOf(PNG, 5 * 1024 * 1024 + 1);
      upload(customer, "big.png", tooBig)
          .andExpect(status().isPayloadTooLarge())
          .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON))
          .andExpect(jsonPath("$.fieldErrors.file").value("The image must be 5 MB or smaller"));
      assertThat(count("media", customer)).isZero();

      upload(customer, "max.png", Arrays.copyOf(PNG, 5 * 1024 * 1024)).andExpect(status().isOk());
    }

    @Test
    void replacingThePhotoDeletesTheOldRowAndFile() throws Exception {
      var customer = TestAccounts.customer(mockMvc);
      var first = photoUrlOf(upload(customer, "1.png", PNG).andExpect(status().isOk()));
      var firstFile = fileFor(first);
      assertThat(firstFile).exists();

      var second = photoUrlOf(upload(customer, "2.jpg", JPEG).andExpect(status().isOk()));

      assertThat(second).isNotEqualTo(first);
      assertThat(firstFile).doesNotExist();
      assertThat(fileFor(second)).exists();
      assertThat(count("media", customer)).isOne();
      mockMvc.perform(get(first)).andExpect(status().isNotFound());
      mockMvc.perform(get(second)).andExpect(status().isOk());
    }

    @Test
    void removingThePhotoDeletesRowAndFileAndIsIdempotent() throws Exception {
      var customer = TestAccounts.customer(mockMvc);
      var url = photoUrlOf(upload(customer, "1.png", PNG).andExpect(status().isOk()));
      var file = fileFor(url);

      mockMvc
          .perform(delete("/api/v1/me/photo").header(HttpHeaders.AUTHORIZATION, customer.bearer()))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.photoUrl").value(nullValue()));
      mockMvc
          .perform(delete("/api/v1/me/photo").header(HttpHeaders.AUTHORIZATION, customer.bearer()))
          .andExpect(status().isOk());

      assertThat(file).doesNotExist();
      assertThat(count("media", customer)).isZero();
      mockMvc
          .perform(get(url))
          .andExpect(status().isNotFound())
          .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON));
    }

    @Test
    void theProProfileCarriesThePhoto() throws Exception {
      var pro = TestAccounts.pro(mockMvc, "Ravi Kumar");
      var url = photoUrlOf(upload(pro, "r.webp", WEBP).andExpect(status().isOk()));

      mockMvc
          .perform(
              get("/api/v1/providers/me/profile").header(HttpHeaders.AUTHORIZATION, pro.bearer()))
          .andExpect(jsonPath("$.photoUrl").value(url));
    }

    @Test
    void uploadingRequiresSignIn() throws Exception {
      mockMvc
          .perform(
              multipart(HttpMethodPut(), "/api/v1/me/photo")
                  .file(new MockMultipartFile("file", "x.png", "image/png", PNG)))
          .andExpect(status().isUnauthorized());
    }

    @Test
    void anUnknownFileIsAProblem404() throws Exception {
      mockMvc
          .perform(get("/api/v1/media/" + UUID.randomUUID()))
          .andExpect(status().isNotFound())
          .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON));
    }

    @Test
    void aPhotoCannotBePointedAtAnotherAccountsFile() throws Exception {
      var asha = TestAccounts.customer(mockMvc);
      var other = TestAccounts.customer(mockMvc);
      var ashaMedia = photoUrlOf(upload(asha, "1.png", PNG).andExpect(status().isOk()));
      var ashaId = UUID.fromString(ashaMedia.substring(ashaMedia.lastIndexOf('/') + 1));

      // The composite FK pins a photo to media its own account owns.
      org.junit.jupiter.api.Assertions.assertThrows(
          org.springframework.dao.DataIntegrityViolationException.class,
          () ->
              jdbc.update(
                  "UPDATE accounts SET photo_media_id = ? WHERE id = ?", ashaId, other.id()));
    }
  }

  @Nested
  class Password {

    @Test
    void changingItNeedsTheCurrentOneAndSignsOutEverywhereElse() throws Exception {
      var email = "pw-" + UUID.randomUUID() + "@example.com";
      var laptop = register(email);
      var phone = login(email, TestAccounts.PASSWORD);
      var tablet = login(email, TestAccounts.PASSWORD);

      var changed =
          changePassword(laptop.bearer, TestAccounts.PASSWORD, "a brand new passphrase")
              .andExpect(status().isOk())
              .andExpect(jsonPath("$.accessToken").isNotEmpty())
              .andExpect(jsonPath("$.account.email").value(email))
              .andReturn();
      var fresh = cookieOf(changed);
      assertThat(changed.getResponse().getHeader(HttpHeaders.SET_COOKIE))
          .contains("HttpOnly", "SameSite=Strict", "Path=/api/v1/auth");

      // Every earlier session is gone, this device's old token included.
      assertThat(refresh(laptop.refresh)).isEqualTo(401);
      assertThat(refresh(phone.refresh)).isEqualTo(401);
      assertThat(refresh(tablet.refresh)).isEqualTo(401);
      assertThat(
              jdbc.queryForObject(
                  "SELECT count(*) FROM refresh_token_families WHERE account_id = ? AND revoked_reason = 'PASSWORD_CHANGED'",
                  Integer.class,
                  laptop.id))
          .isEqualTo(3);
      // The new session on this device works and stays signed in.
      assertThat(refresh(fresh)).isEqualTo(200);

      // The old password no longer logs in; the new one does.
      loginStatus(email, TestAccounts.PASSWORD).andExpect(status().isUnauthorized());
      loginStatus(email, "a brand new passphrase").andExpect(status().isOk());
    }

    @Test
    void aWrongCurrentPasswordChangesNothing() throws Exception {
      var email = "pw-" + UUID.randomUUID() + "@example.com";
      var laptop = register(email);
      var phone = login(email, TestAccounts.PASSWORD);

      changePassword(laptop.bearer, "not my password", "a brand new passphrase")
          .andExpect(status().isBadRequest())
          .andExpect(content().contentTypeCompatibleWith(PROBLEM_JSON))
          .andExpect(
              jsonPath("$.fieldErrors.currentPassword").value("That isn’t your current password"));

      assertThat(refresh(phone.refresh)).isEqualTo(200);
      loginStatus(email, TestAccounts.PASSWORD).andExpect(status().isOk());
    }

    @Test
    void theNewPasswordFollowsTheSignUpRules() throws Exception {
      var laptop = register("pw-" + UUID.randomUUID() + "@example.com");

      changePassword(laptop.bearer, TestAccounts.PASSWORD, "short")
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.fieldErrors.newPassword").value("Use at least 10 characters"));
      changePassword(laptop.bearer, TestAccounts.PASSWORD, "é".repeat(40))
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.fieldErrors.newPassword").isNotEmpty());
      changePassword(laptop.bearer, TestAccounts.PASSWORD, TestAccounts.PASSWORD)
          .andExpect(status().isBadRequest())
          .andExpect(jsonPath("$.fieldErrors.newPassword").isNotEmpty());
      changePassword(laptop.bearer, "", "a brand new passphrase")
          .andExpect(status().isBadRequest())
          .andExpect(
              jsonPath("$.fieldErrors.currentPassword").value("Enter your current password"));
    }

    @Test
    void guessingTheCurrentPasswordIsThrottled() throws Exception {
      var laptop = register("pw-" + UUID.randomUUID() + "@example.com");

      for (var attempt = 0; attempt < 5; attempt++) {
        changePassword(laptop.bearer, "wrong guess " + attempt, "a brand new passphrase")
            .andExpect(status().isBadRequest());
      }
      changePassword(laptop.bearer, TestAccounts.PASSWORD, "a brand new passphrase")
          .andExpect(status().isTooManyRequests())
          .andExpect(header().exists(HttpHeaders.RETRY_AFTER));
    }

    @Test
    void requiresSignIn() throws Exception {
      mockMvc
          .perform(
              post("/api/v1/me/password")
                  .contentType(MediaType.APPLICATION_JSON)
                  .content("{\"currentPassword\": \"a\", \"newPassword\": \"b\"}"))
          .andExpect(status().isUnauthorized());
    }
  }

  // --- helpers ---------------------------------------------------------------------------------

  private record Session(UUID id, String bearer, String refresh) {}

  private static org.springframework.http.HttpMethod HttpMethodPut() {
    return org.springframework.http.HttpMethod.PUT;
  }

  private ResultActions me(SignedIn account) throws Exception {
    return mockMvc.perform(get("/api/v1/me").header(HttpHeaders.AUTHORIZATION, account.bearer()));
  }

  private ResultActions updateMe(SignedIn account, String name, String phone) throws Exception {
    var body =
        """
        {"displayName": "%s", "phone": "%s"}
        """
            .formatted(name, phone);
    return mockMvc.perform(
        put("/api/v1/me")
            .header(HttpHeaders.AUTHORIZATION, account.bearer())
            .contentType(MediaType.APPLICATION_JSON)
            .content(body));
  }

  private ResultActions upload(SignedIn account, String filename, byte[] content) throws Exception {
    return mockMvc.perform(
        multipart(HttpMethodPut(), "/api/v1/me/photo")
            .file(new MockMultipartFile("file", filename, "image/png", content))
            .header(HttpHeaders.AUTHORIZATION, account.bearer()));
  }

  private String photoUrlOf(ResultActions result) throws Exception {
    return JsonPath.read(body(result), "$.photoUrl");
  }

  private Path fileFor(String photoUrl) {
    var id = photoUrl.substring(photoUrl.lastIndexOf('/') + 1);
    var key =
        jdbc.queryForObject("SELECT storage_key FROM media WHERE id = ?::uuid", String.class, id);
    return mediaProperties.storagePath().toAbsolutePath().resolve(key);
  }

  private int count(String table, SignedIn owner) {
    var column = table.equals("media") ? "owner_account_id" : "id";
    return jdbc.queryForObject(
        "SELECT count(*) FROM " + table + " WHERE " + column + " = ?", Integer.class, owner.id());
  }

  private static String body(ResultActions result) throws Exception {
    return body(result.andReturn());
  }

  private static String body(org.springframework.test.web.servlet.MvcResult result)
      throws Exception {
    return result.getResponse().getContentAsString(StandardCharsets.UTF_8);
  }

  private Session register(String email) throws Exception {
    var json =
        """
        {"displayName": "Asha Rao", "email": "%s", "password": "%s", "role": "CUSTOMER"}
        """
            .formatted(email, TestAccounts.PASSWORD);
    return session(
        mockMvc
            .perform(
                post("/api/v1/auth/register").contentType(MediaType.APPLICATION_JSON).content(json))
            .andExpect(status().isCreated())
            .andReturn());
  }

  private Session login(String email, String password) throws Exception {
    return session(loginStatus(email, password).andExpect(status().isOk()).andReturn());
  }

  private ResultActions loginStatus(String email, String password) throws Exception {
    var json =
        """
        {"email": "%s", "password": "%s"}
        """
            .formatted(email, password);
    return mockMvc.perform(
        post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON).content(json));
  }

  private Session session(org.springframework.test.web.servlet.MvcResult result) throws Exception {
    return new Session(
        UUID.fromString(JsonPath.read(body(result), "$.account.id")),
        "Bearer " + JsonPath.<String>read(body(result), "$.accessToken"),
        cookieOf(result));
  }

  private static String cookieOf(org.springframework.test.web.servlet.MvcResult result) {
    var matcher = COOKIE_VALUE.matcher(result.getResponse().getHeader(HttpHeaders.SET_COOKIE));
    assertThat(matcher.find()).isTrue();
    return matcher.group(1);
  }

  private ResultActions changePassword(String bearer, String current, String next)
      throws Exception {
    var json =
        """
        {"currentPassword": "%s", "newPassword": "%s"}
        """
            .formatted(current, next);
    return mockMvc.perform(
        post("/api/v1/me/password")
            .header(HttpHeaders.AUTHORIZATION, bearer)
            .contentType(MediaType.APPLICATION_JSON)
            .content(json));
  }

  private int refresh(String token) throws Exception {
    return mockMvc
        .perform(post("/api/v1/auth/refresh").cookie(new Cookie(COOKIE, token)))
        .andReturn()
        .getResponse()
        .getStatus();
  }

  private static byte[] render(String format, int type) {
    var image = new BufferedImage(16, 16, type);
    var graphics = image.createGraphics();
    graphics.setColor(Color.ORANGE);
    graphics.fillRect(0, 0, 16, 16);
    graphics.dispose();
    var out = new ByteArrayOutputStream();
    try {
      ImageIO.write(image, format, out);
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
    return out.toByteArray();
  }

  private static byte[] resource(String name) {
    try (var in = AccountSettingsIntegrationTest.class.getResourceAsStream("/images/" + name)) {
      return in.readAllBytes();
    } catch (IOException e) {
      throw new UncheckedIOException(e);
    }
  }

  private static byte[] concat(byte[] head, String tail) {
    var rest = tail.getBytes(StandardCharsets.UTF_8);
    var all = Arrays.copyOf(head, head.length + rest.length);
    System.arraycopy(rest, 0, all, head.length, rest.length);
    return all;
  }

  private static byte[] bytes(int... values) {
    var result = new byte[values.length];
    for (var i = 0; i < values.length; i++) {
      result[i] = (byte) values[i];
    }
    return result;
  }
}
