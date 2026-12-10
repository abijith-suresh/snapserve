package com.snapserve.booking;

import com.snapserve.account.AccountRole;
import com.snapserve.account.AccountService;
import com.snapserve.account.AccountService.Contact;
import com.snapserve.account.CustomerAddress;
import com.snapserve.booking.AvailabilityService.SlotCheck;
import com.snapserve.provider.BookingTermsService;
import com.snapserve.shared.Paging;
import com.snapserve.shared.exception.ApiException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The booking module's entry point: every booking is created, and later moved through its states,
 * here and nowhere else.
 *
 * <p>Creating a booking locks the pro's row first (see {@link BookingTermsService#lockForBooking}),
 * then checks the chosen start against the pro's working hours and bookings with the same rules the
 * slot list uses. A second request for an overlapping time waits for the lock, then sees the first
 * booking and is refused, so a pro is never booked twice. A partial unique index on the start time
 * backs this up in the database.
 */
@Service
public class BookingService {

  static final String NO_PRO = "There is no such pro";
  static final String NO_SERVICE = "This pro doesn’t offer that service";
  static final String SERVICE_PAUSED = "This service isn’t being offered right now";
  static final String NOT_TAKING = "This pro isn’t taking bookings right now";
  static final String TAKEN = "Someone else just booked this time. Choose another one.";
  static final String NOT_OFFERED = "This time can’t be booked any more. Choose another one.";
  static final String OTHER_CITY = "This pro doesn’t work in that city";
  static final String CUSTOMERS_ONLY = "Only customers can book";
  static final String NOT_FOUND = "There is no such booking";
  private static final String ONE_ACTIVE_PER_START = "bookings_provider_active_start_key";

  private final BookingRepository bookings;
  private final BookingTermsService terms;
  private final AvailabilityService availability;
  private final AccountService accounts;
  private final ApplicationEventPublisher events;

  BookingService(
      BookingRepository bookings,
      BookingTermsService terms,
      AvailabilityService availability,
      AccountService accounts,
      ApplicationEventPublisher events) {
    this.bookings = bookings;
    this.terms = terms;
    this.availability = availability;
    this.accounts = accounts;
    this.events = events;
  }

  /**
   * A customer asks a pro for a time slot. The booking starts REQUESTED and copies the service, the
   * price and the address. Publishes {@link BookingRequested}.
   *
   * @throws ApiException 403 for anyone but an active customer; 404 when the pro isn't listed or
   *     doesn't offer the service; 400 with field errors for a bad length or address; 409 when the
   *     service is paused, the pro takes no bookings, or the start is no longer free (a field error
   *     on {@code start})
   */
  @Transactional
  public BookingView request(UUID customerId, NewBooking input) {
    var customer =
        accounts
            .find(customerId)
            .orElseThrow(
                () -> new ApiException(HttpStatus.UNAUTHORIZED, "Authentication is required"));
    if (customer.suspended()) {
      throw new ApiException(HttpStatus.FORBIDDEN, "This account is suspended");
    }
    if (customer.account().role() != AccountRole.CUSTOMER) {
      throw new ApiException(HttpStatus.FORBIDDEN, CUSTOMERS_ONLY);
    }

    // Everything below runs under the pro's lock.
    var pro =
        terms
            .lockForBooking(input.providerId())
            .filter(BookingTermsService.ProviderTerms::listed)
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, NO_PRO));
    var offering =
        terms
            .offering(pro.providerId(), input.offeringId())
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, NO_SERVICE));
    if (!offering.active()) {
      throw new ApiException(
          HttpStatus.CONFLICT, SERVICE_PAUSED, Map.of("offeringId", SERVICE_PAUSED));
    }
    var quote = Quote.of(offering, input.durationMinutes());
    var city =
        pro.cities().stream()
            .map(item -> item.name())
            .filter(name ->
                name.toLowerCase(Locale.ROOT)
                    .equals(input.address().city().strip().toLowerCase(Locale.ROOT)))
            .findFirst()
            .orElseThrow(() ->
                new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "Request validation failed",
                    Map.of("city", OTHER_CITY)));
    if (pro.hours().isEmpty()) {
      throw new ApiException(HttpStatus.CONFLICT, NOT_TAKING);
    }
    var check =
        availability.check(pro.providerId(), pro.hours(), input.start(), quote.durationMinutes());
    if (check == SlotCheck.NOT_OFFERED) {
      throw slotProblem(NOT_OFFERED);
    }
    if (check == SlotCheck.TAKEN) {
      throw slotProblem(TAKEN);
    }

    var address = input.address();
    var stored =
        new Snapshot.Address(
            address.line1().strip(),
            blankToNull(address.line2()),
            city,
            address.postalCode().strip());
    var booking =
        Booking.request(
            customerId,
            pro.providerId(),
            new Snapshot.Service(
                offering.id(),
                offering.title(),
                offering.category().slug(),
                offering.category().name(),
                offering.pricingType(),
                offering.price(),
                offering.currency()),
            input.start(),
            quote.durationMinutes(),
            quote.price(),
            stored,
            blankToNull(input.note()));
    try {
      booking = bookings.saveAndFlush(booking);
    } catch (DataIntegrityViolationException e) {
      if (String.valueOf(e.getMostSpecificCause().getMessage()).contains(ONE_ACTIVE_PER_START)) {
        throw slotProblem(TAKEN);
      }
      throw e;
    }
    if (input.saveAddress()) {
      accounts.saveAddress(
          customerId,
          new CustomerAddress(stored.line1(), stored.line2(), stored.city(), stored.postalCode()));
    }

    var snapshot = booking.snapshot();
    events.publishEvent(
        new BookingRequested(
            snapshot.id(), customerId, snapshot.providerId(), snapshot.scheduledStart()));
    return view(List.of(snapshot)).getFirst();
  }

  /**
   * A booking the account is a party to.
   *
   * @throws ApiException 404 when there is no such booking or the account isn't its customer or
   *     pro, so others can't learn that it exists
   */
  @Transactional(readOnly = true)
  public BookingView get(UUID accountId, UUID bookingId) {
    var booking =
        bookings
            .findById(bookingId)
            .map(Booking::snapshot)
            .filter(b -> b.customerId().equals(accountId) || b.providerId().equals(accountId))
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, NOT_FOUND));
    return view(List.of(booking)).getFirst();
  }

  /** The account's bookings, as customer or pro, latest start first. */
  @Transactional(readOnly = true)
  public Paging.Page<BookingView> list(UUID accountId, Paging paging) {
    var page =
        bookings.findForParty(
            accountId,
            PageRequest.of(
                paging.page(),
                paging.size(),
                Sort.by(Sort.Order.desc("scheduledStart"), Sort.Order.desc("id"))));
    return paging.page(
        view(page.getContent().stream().map(Booking::snapshot).toList()), page.getTotalElements());
  }

  private List<BookingView> view(List<Snapshot> snapshots) {
    var ids = new ArrayList<UUID>();
    snapshots.forEach(b -> {
      ids.add(b.customerId());
      ids.add(b.providerId());
    });
    var contacts = accounts.contacts(ids);
    return snapshots.stream()
        .map(b ->
            new BookingView(
                b, contacts.get(b.providerId()), contacts.get(b.customerId()).displayName()))
        .toList();
  }

  private static ApiException slotProblem(String message) {
    return new ApiException(HttpStatus.CONFLICT, message, Map.of("start", message));
  }

  private static String blankToNull(String value) {
    return value == null || value.isBlank() ? null : value.strip();
  }

  /**
   * What a customer asks for.
   *
   * @param durationMinutes required for hourly services; optional for fixed ones
   * @param saveAddress also keep the address on the customer's profile for next time
   */
  public record NewBooking(
      UUID providerId,
      UUID offeringId,
      Instant start,
      Integer durationMinutes,
      Snapshot.Address address,
      String note,
      boolean saveAddress) {}

  /** A booking with the names of the people on it, as they are now. */
  public record BookingView(Snapshot booking, Contact provider, String customerName) {}
}
