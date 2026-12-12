package com.snapserve.booking.web;

import com.snapserve.booking.BookingService.BookingView;
import com.snapserve.booking.BookingStatus;
import com.snapserve.media.MediaService;
import com.snapserve.provider.PricingType;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.media.Schema.RequiredMode;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.ZoneId;
import java.util.UUID;

@Schema(
    name = "Booking",
    description =
        "A booking. The service, price and address are as they were when it was made; later edits"
            + " to the pro's service or the customer's profile don't change them.")
public record BookingResponse(
    @Schema(requiredMode = RequiredMode.REQUIRED) UUID id,
    @Schema(requiredMode = RequiredMode.REQUIRED) BookingStatus status,
    @Schema(requiredMode = RequiredMode.REQUIRED) Instant scheduledStart,
    @Schema(requiredMode = RequiredMode.REQUIRED) Instant scheduledEnd,
    @Schema(requiredMode = RequiredMode.REQUIRED, example = "120") int durationMinutes,
    @Schema(
            requiredMode = RequiredMode.REQUIRED,
            description = "IANA zone to show times in",
            example = "Asia/Kolkata")
        String timeZone,
    @Schema(requiredMode = RequiredMode.REQUIRED) BookedService service,
    @Schema(requiredMode = RequiredMode.REQUIRED) BookingPrice price,
    @Schema(requiredMode = RequiredMode.REQUIRED) ServiceAddress address,
    @Schema(description = "The customer's note to the pro") String note,
    @Schema(requiredMode = RequiredMode.REQUIRED) BookingPro pro,
    @Schema(requiredMode = RequiredMode.REQUIRED) BookingCustomer customer,
    @Schema(requiredMode = RequiredMode.REQUIRED) Instant createdAt) {

  static BookingResponse from(BookingView view, ZoneId zone) {
    var b = view.booking();
    var service = b.service();
    var address = b.address();
    return new BookingResponse(
        b.id(),
        b.status(),
        b.scheduledStart(),
        b.scheduledEnd(),
        b.durationMinutes(),
        zone.getId(),
        new BookedService(
            service.offeringId(),
            service.title(),
            new BookedCategory(service.categorySlug(), service.categoryName()),
            service.pricingType(),
            service.unitPrice(),
            service.currency()),
        new BookingPrice(
            b.agreedPrice(), service.currency(), service.pricingType() == PricingType.HOURLY),
        new ServiceAddress(address.line1(), address.line2(), address.city(), address.postalCode()),
        b.customerNote(),
        new BookingPro(
            b.providerId(),
            view.provider().displayName(),
            MediaService.urlFor(view.provider().photoMediaId())),
        new BookingCustomer(b.customerId(), view.customerName()),
        b.createdAt());
  }

  @Schema(name = "BookedService", description = "The service as it was when booked")
  public record BookedService(
      @Schema(
              requiredMode = RequiredMode.REQUIRED,
              description = "The live service, which may have changed since")
          UUID offeringId,
      @Schema(requiredMode = RequiredMode.REQUIRED, example = "Deep clean a kitchen") String title,
      @Schema(requiredMode = RequiredMode.REQUIRED) BookedCategory category,
      @Schema(requiredMode = RequiredMode.REQUIRED) PricingType pricingType,
      @Schema(
              requiredMode = RequiredMode.REQUIRED,
              description = "Fixed price, or hourly rate for HOURLY",
              example = "350")
          BigDecimal unitPrice,
      @Schema(requiredMode = RequiredMode.REQUIRED, example = "INR") String currency) {}

  @Schema(name = "BookedCategory")
  public record BookedCategory(
      @Schema(requiredMode = RequiredMode.REQUIRED, example = "cleaning") String slug,
      @Schema(requiredMode = RequiredMode.REQUIRED, example = "Cleaning") String name) {}

  @Schema(name = "BookingPrice")
  public record BookingPrice(
      @Schema(
              requiredMode = RequiredMode.REQUIRED,
              description = "The fixed price, or the hourly rate times the hours booked",
              example = "700")
          BigDecimal amount,
      @Schema(requiredMode = RequiredMode.REQUIRED, example = "INR") String currency,
      @Schema(
              requiredMode = RequiredMode.REQUIRED,
              description = "True for hourly work: the final bill depends on the time taken")
          boolean estimate) {}

  @Schema(name = "ServiceAddress", description = "Where the job is")
  public record ServiceAddress(
      @Schema(requiredMode = RequiredMode.REQUIRED) String line1,
      String line2,
      @Schema(requiredMode = RequiredMode.REQUIRED) String city,
      @Schema(requiredMode = RequiredMode.REQUIRED) String postalCode) {}

  @Schema(name = "BookingPro")
  public record BookingPro(
      @Schema(requiredMode = RequiredMode.REQUIRED) UUID id,
      @Schema(requiredMode = RequiredMode.REQUIRED) String displayName,
      @Schema(description = "Where the photo loads from; unset means show initials")
          String photoUrl) {}

  @Schema(name = "BookingCustomer")
  public record BookingCustomer(
      @Schema(requiredMode = RequiredMode.REQUIRED) UUID id,
      @Schema(requiredMode = RequiredMode.REQUIRED) String displayName) {}
}
