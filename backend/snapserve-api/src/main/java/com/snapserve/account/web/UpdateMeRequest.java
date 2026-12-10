package com.snapserve.account.web;

import com.fasterxml.jackson.annotation.JsonIgnore;
import com.fasterxml.jackson.annotation.JsonProperty;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * The name and phone on the signed-in account, replaced as a whole. A class rather than a record
 * because {@code phone} must be present yet may be null: a client that forgets it must not silently
 * erase the number, and a record cannot tell "absent" from "null".
 */
@Schema(description = "The name and phone on the signed-in account, replaced as a whole")
public final class UpdateMeRequest {

  @Schema(requiredMode = RequiredMode.REQUIRED, example = "Asha Rao", maxLength = 120)
  @NotBlank(message = "Enter your name")
  @Size(max = 120, message = "Use at most 120 characters")
  private String displayName;

  @Schema(
      requiredMode = RequiredMode.REQUIRED,
      nullable = true,
      description =
          "7 to 15 digits, with spaces, brackets and dashes and an optional leading +. Always"
              + " sent: null or empty removes it (pros must keep one), a missing field is a 400.",
      example = "+91 98765 43210",
      maxLength = 32)
  @Size(max = 32, message = "Use at most 32 characters")
  @Pattern(
      regexp = "^$|^\\s*(?=(?:\\D*\\d){7,15}\\D*$)\\+?[0-9][0-9 ()-]*[0-9]\\s*$",
      message = "Enter a valid phone number, like +91 98765 43210")
  private String phone;

  private boolean phoneSent;

  public String getDisplayName() {
    return displayName;
  }

  @JsonProperty("displayName")
  public void setDisplayName(String displayName) {
    this.displayName = displayName;
  }

  public String getPhone() {
    return phone;
  }

  @JsonProperty("phone")
  public void setPhone(String phone) {
    this.phone = phone;
    this.phoneSent = true;
  }

  /** Whether the JSON had a {@code phone} property at all, null or not. */
  @JsonIgnore
  @Schema(hidden = true)
  public boolean isPhoneSent() {
    return phoneSent;
  }
}
