package com.snapserve.booking;

import com.snapserve.account.AccountRole;
import com.snapserve.account.AccountService;
import com.snapserve.account.AccountService.Contact;
import com.snapserve.account.CustomerAddress;
import com.snapserve.booking.AvailabilityService.SlotCheck;
import com.snapserve.provider.BookingTermsService;
import com.snapserve.shared.Paging;
import com.snapserve.shared.exception.ApiException;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.hibernate.exception.ConstraintViolationException;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

/**
 * The booking module's entry point: every booking is created, and later moved through its states,
 * here and nowhere else.
 *
 * <p>Creating a booking locks the customer's row, then the pro's (see {@link
 * BookingTermsService#lockForBooking}), and only then checks the chosen start against the pro's
 * working hours and bookings with the same rules the slot list uses, and the customer's open
 * requests against the limits. A second request for an overlapping time waits for the lock, then
 * sees the first booking and is refused, so a pro is never booked twice. A partial unique index on
 * the start time backs this up in the database. Every request takes the locks in the same order, so
 * two requests never wait for each other in a circle.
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
  static final String TERMS_CHANGED =
      "The pro changed this service since you opened the page. Check the new terms and send again.";
  static final String BUSY =
      "Lots of people are booking this pro right now. Try again in a moment.";

  /** Open requests one customer may have waiting with one pro. */
  static final int MAX_OPEN_PER_PRO = 2;

  /** Open requests one customer may have waiting in all. */
  static final int MAX_OPEN = 10;

  static final String TOO_MANY_WITH_PRO =
      "You already have "
          + MAX_OPEN_PER_PRO
          + " requests waiting for this pro. Wait for an answer before asking for another time.";
  static final String TOO_MANY =
      "You have "
          + MAX_OPEN
          + " requests waiting for answers. Wait for some before asking for more.";

  /**
   * How long a request waits for another booking of the same customer or pro to finish before
   * giving up with a 503, instead of piling up connections behind a stuck transaction.
   */
  static final String LOCK_TIMEOUT = "5s";

  static final String ONE_ACTIVE_PER_START = "bookings_provider_active_start_key";

  private final BookingRepository bookings;
  private final BookingTermsService terms;
  private final AvailabilityService availability;
  private final AccountService accounts;
  private final ApplicationEventPublisher events;
  private final JdbcClient jdbc;
  private final Clock clock;

  BookingService(
      BookingRepository bookings,
      BookingTermsService terms,
      AvailabilityService availability,
      AccountService accounts,
      ApplicationEventPublisher events,
      JdbcClient jdbc,
      Clock clock) {
    this.bookings = bookings;
    this.terms = terms;
    this.availability = availability;
    this.accounts = accounts;
    this.events = events;
    this.jdbc = jdbc;
    this.clock = clock;
  }

  /**
   * A customer asks a pro for a time slot. The booking starts REQUESTED and copies the service, the
   * price and the address. Publishes {@link BookingRequested}.
   *
   * @throws ApiException 403 for anyone but an active customer; 404 when the pro isn't listed or
   *     doesn't offer the service; 400 with field errors for a bad length or address; 409 when the
   *     service is paused, the pro takes no bookings, the customer has too many open requests, the
   *     service's terms or price differ from what the customer saw (with a {@code revisedQuote}),
   *     or the start is no longer free (a field error on {@code start}); 503 when another booking
   *     holds the customer's or the pro's lock for longer than {@link #LOCK_TIMEOUT}
   */
  // READ COMMITTED on purpose, whatever the database default: after waiting for the locks, each
  // statement must see the bookings that the transactions it waited for committed. Under
  // REPEATABLE READ or SERIALIZABLE the snapshot would predate them and the overlap check would
  // miss the booking that just took the slot.
  @Transactional(isolation = Isolation.READ_COMMITTED)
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

    // Everything below runs under the customer's lock, then the pro's.
    var pro = lock(customerId, input.providerId());
    long open = bookings.countByCustomerIdAndStatus(customerId, BookingStatus.REQUESTED);
    if (open >= MAX_OPEN) {
      throw new ApiException(HttpStatus.CONFLICT, TOO_MANY);
    }
    long openWithPro =
        bookings.countByCustomerIdAndProviderIdAndStatus(
            customerId, pro.providerId(), BookingStatus.REQUESTED);
    if (openWithPro >= MAX_OPEN_PER_PRO) {
      throw new ApiException(HttpStatus.CONFLICT, TOO_MANY_WITH_PRO);
    }
    var offering =
        terms
            .offering(pro.providerId(), input.offeringId())
            .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, NO_SERVICE));
    if (!offering.active()) {
      throw new ApiException(
          HttpStatus.CONFLICT, SERVICE_PAUSED, Map.of("offeringId", SERVICE_PAUSED));
    }
    // The customer agreed to the terms their page showed. Checked under the pro's lock and before
    // anything is written, so a pro's edit that committed since then is always caught here.
    var agreement = Quote.agree(offering, input.durationMinutes(), input.seen());
    if (agreement.revision() != null) {
      throw new ApiException(
          HttpStatus.CONFLICT,
          TERMS_CHANGED,
          Map.of(),
          Map.of("revisedQuote", agreement.revision()));
    }
    var quote = agreement.quote();
    var place = input.place();
    var city =
        pro.cities().stream()
            .filter(item -> item.slug().equals(place.citySlug().strip()))
            .map(item -> item.name())
            .findFirst()
            .orElseThrow(() ->
                new ApiException(
                    HttpStatus.BAD_REQUEST,
                    "Request validation failed",
                    Map.of("citySlug", OTHER_CITY)));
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

    var stored =
        new Snapshot.Address(
            place.line1().strip(), blankToNull(place.line2()), city, place.postalCode().strip());
    var booking =
        Booking.request(
            clock.instant(),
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
      if (isSlotClash(e)) {
        throw slotProblem(TAKEN);
      }
      throw e;
    } catch (PessimisticLockingFailureException e) {
      throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, BUSY);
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

  /**
   * Takes the customer's lock, then the pro's, each waiting at most {@link #LOCK_TIMEOUT}.
   *
   * @return the pro's terms, read under the lock
   */
  private BookingTermsService.ProviderTerms lock(UUID customerId, UUID providerId) {
    // Local to this transaction: the setting ends with it.
    jdbc.sql("SELECT set_config('lock_timeout', :timeout, true)")
        .param("timeout", LOCK_TIMEOUT)
        .query(String.class)
        .single();
    try {
      if (!accounts.lockCustomerForBooking(customerId)) {
        throw new ApiException(HttpStatus.FORBIDDEN, CUSTOMERS_ONLY);
      }
      return terms
          .lockForBooking(providerId)
          .filter(BookingTermsService.ProviderTerms::listed)
          .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, NO_PRO));
    } catch (PessimisticLockingFailureException e) {
      throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, BUSY);
    }
  }

  /**
   * Whether a failed insert broke the one-live-booking-per-start index: another booking took the
   * slot, which the lock should have prevented, so the request gets the same answer as a taken
   * slot. Matches the constraint by name, so other integrity failures still surface as errors.
   */
  static boolean isSlotClash(DataIntegrityViolationException e) {
    for (Throwable cause = e; cause != null; cause = cause.getCause()) {
      if (cause instanceof ConstraintViolationException violation
          && ONE_ACTIVE_PER_START.equals(violation.getConstraintName())) {
        return true;
      }
    }
    return false;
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
   * @param place where the job is; the booking stores the city's name
   * @param seen the service's terms and the price as the customer's page showed them
   * @param saveAddress also keep the address on the customer's profile for next time
   */
  public record NewBooking(
      UUID providerId,
      UUID offeringId,
      Instant start,
      Integer durationMinutes,
      Place place,
      Quote.Seen seen,
      String note,
      boolean saveAddress) {

    /** An address as entered, with the city named by its slug. */
    public record Place(String line1, String line2, String citySlug, String postalCode) {}
  }

  /** A booking with the names of the people on it, as they are now. */
  public record BookingView(Snapshot booking, Contact provider, String customerName) {}
}
