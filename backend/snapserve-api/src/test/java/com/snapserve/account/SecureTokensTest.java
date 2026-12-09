package com.snapserve.account;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Base64;
import java.util.HashSet;
import org.junit.jupiter.api.Test;

class SecureTokensTest {

  @Test
  void tokensAre256RandomBitsInUrlSafeBase64() {
    var token = SecureTokens.newToken();
    assertThat(token).hasSize(43).matches("[A-Za-z0-9_-]+");
    assertThat(Base64.getUrlDecoder().decode(token)).hasSize(32);
  }

  @Test
  void tokensDoNotRepeat() {
    var seen = new HashSet<String>();
    for (int i = 0; i < 1000; i++) {
      assertThat(seen.add(SecureTokens.newToken())).isTrue();
    }
  }

  @Test
  void hashIsHexSha256() {
    // Known vector: SHA-256("abc").
    assertThat(SecureTokens.hash("abc"))
        .isEqualTo("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
    assertThat(SecureTokens.hash(SecureTokens.newToken())).hasSize(64).matches("[0-9a-f]+");
  }
}
