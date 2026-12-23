package com.snapserve.booking;

import com.snapserve.account.AccountService;
import com.snapserve.account.AccountService.Contact;
import com.snapserve.account.CustomerAddress;
import com.snapserve.booking.AvailabilityService.SlotCheck;
import com.snapserve.provider.BookingTermsService;
import com.snapserve.shared.Paging;
import com.snapserve.shared.exception.ApiException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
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
 * here and nowhere else. Each change publishes exactly one {@link BookingEvent}.
 *
 * <p>Creating a booking locks the customer's row, then the pro's (see {@link
 * BookingTermsService#lockForBooking}), and only then checks the chosen start against the pro's
 * working hours and bookings with the same rules the slot list uses, and the customer's open
 * requests against the limits. A second request for an overlapping time waits for the lock, then
 * sees the first booking and is refused, so a pro is never booked twice. A partial unique index on
 * the start time backs this up in the database. Every request takes the locks in the same order, so
 * two requests never wait for each other in a circle.
 *
 * <p>A transition (accept, decline, cancel, complete, expire) locks only the booking's row, then
 * checks {@link BookingLifecycle} against the status it reads under that lock. Two people acting on
 * one booking at once therefore run one after the other, and the second is judged by what the first
 * left behind. Where that rules it out (accepting what was just cancelled) it gets a 409 naming the
 * status. Where it doesn't, both succeed: a customer may still cancel a booking the pro has just
 * accepted, unless the cancel names the status it was decided on (see {@link #cancel}).
 */
@Service
public class BookingService {

  /** How long after a confirmed job's end each side still gets the other's phone number. */
  static final Duration PHONES_SHARED_AFTER_END = Duration.ofDays(7);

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
  static final String BUSY_BOOKING =
      "Someone else is changing this booking right now. Try again in a moment.";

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

  static final String REASON_REQUIRED = "Tell the customer why you’re cancelling";
  static final String MOVED_ON =
      "The pro confirmed this booking while you were looking at it, so nothing was cancelled. Check"
          + " it and cancel again if you still want to.";

  private final BookingRepository bookings;
  private final BookingTermsService terms;
  private final AvailabilityService availability;
  private final AccountService accounts;
  private final BookingReviews reviews;
  private final ApplicationEventPublisher events;
  private final JdbcClient jdbc;
  private final Clock clock;

  BookingService(
      BookingRepository bookings,
      BookingTermsService terms,
      AvailabilityService availability,
      AccountService accounts,
      BookingReviews reviews,
      ApplicationEventPublisher events,
      JdbcClient jdbc,
      Clock clock) {
    this.bookings = bookings;
    this.terms = terms;
    this.availability = availability;
    this.accounts = accounts;
    this.reviews = reviews;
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
    return single(customerId, snapshot);
  }

  /**
   * The booked pro takes a request. Publishes {@link BookingConfirmed}.
   *
   * @throws ApiException 404 when there is no such booking or the account isn't its pro; 409 when
   *     it isn't a request any more or its start has passed; 503 when another change holds the
   *     booking for longer than {@link #LOCK_TIMEOUT}
   */
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public BookingView accept(UUID accountId, UUID bookingId) {
    return transition(
        accountId,
        bookingId,
        BookingAction.ACCEPT,
        (booking, by, now) -> {
          booking.confirm(now);
          var b = booking.snapshot();
          return new BookingConfirmed(b.id(), b.customerId(), b.providerId(), b.scheduledStart());
        });
  }

  /**
   * The booked pro turns a request down, optionally saying why. The time is free again at once.
   * Publishes {@link BookingDeclined}.
   *
   * @throws ApiException as {@link #accept}
   */
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public BookingView decline(UUID accountId, UUID bookingId, String note) {
    var text = blankToNull(note);
    return transition(
        accountId,
        bookingId,
        BookingAction.DECLINE,
        (booking, by, now) -> {
          booking.decline(now, text);
          var b = booking.snapshot();
          return new BookingDeclined(
              b.id(), b.customerId(), b.providerId(), b.scheduledStart(), text);
        });
  }

  /**
   * The customer withdraws a request or a confirmed booking before it starts, with an optional
   * reason; or the pro calls off a confirmed booking, with a required one. The time is free again
   * at once. Publishes {@link BookingCancelled}.
   *
   * @param expected the status the caller saw when deciding to cancel, or null not to check; a
   *     request the pro has meanwhile confirmed is then left alone
   * @throws ApiException 404 when there is no such booking or the account isn't on it; 400 with a
   *     field error on {@code reason} when the pro gives none; 409 when the booking is closed,
   *     already started (for the customer), or still a request (for the pro, who declines those);
   *     503 as {@link #accept}
   */
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public BookingView cancel(UUID accountId, UUID bookingId, String reason, BookingStatus expected) {
    var text = blankToNull(reason);
    return transition(
        accountId,
        bookingId,
        BookingAction.CANCEL,
        (booking, by, now) -> {
          if (expected != null && booking.status() != expected) {
            throw refused(
                HttpStatus.CONFLICT,
                expected == BookingStatus.REQUESTED
                    ? MOVED_ON
                    : BookingLifecycle.wrongStatusMessage(booking.status(), BookingAction.CANCEL),
                booking);
          }
          if (by == BookingParty.PROVIDER && text == null) {
            throw new ApiException(
                HttpStatus.BAD_REQUEST,
                "Request validation failed",
                Map.of("reason", REASON_REQUIRED));
          }
          booking.cancel(now, by, text);
          var b = booking.snapshot();
          return new BookingCancelled(
              b.id(), b.customerId(), b.providerId(), b.scheduledStart(), by, text);
        });
  }

  /**
   * The booked pro marks a confirmed job done, once its scheduled end has passed. Publishes {@link
   * BookingCompleted}.
   *
   * @throws ApiException 404 as {@link #accept}; 409 when it isn't confirmed or hasn't ended yet;
   *     503 as {@link #accept}
   */
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public BookingView complete(UUID accountId, UUID bookingId) {
    return transition(
        accountId,
        bookingId,
        BookingAction.COMPLETE,
        (booking, by, now) -> {
          booking.complete(now);
          var b = booking.snapshot();
          return new BookingCompleted(b.id(), b.customerId(), b.providerId(), b.scheduledStart());
        });
  }

  /** Requests whose start time has passed without an answer, earliest first. */
  @Transactional(readOnly = true)
  public List<UUID> dueToExpire() {
    return bookings.findDueToExpire(clock.instant());
  }

  /**
   * Closes one request still unanswered at its start time and publishes {@link BookingExpired}, in
   * its own transaction. A request a pro is answering at this moment is skipped: their answer
   * either lands first or is refused for being late, and the next run expires it.
   *
   * @return whether it expired
   */
  @Transactional(isolation = Isolation.READ_COMMITTED)
  public boolean expire(UUID bookingId) {
    var now = clock.instant();
    var due =
        bookings
            .lockRequestIfFree(bookingId)
            .filter(b -> BookingLifecycle.expires(b.status(), b.scheduledStart(), now));
    due.ifPresent(booking -> {
      booking.expire(now);
      bookings.flush();
      var b = booking.snapshot();
      events.publishEvent(
          new BookingExpired(b.id(), b.customerId(), b.providerId(), b.scheduledStart()));
    });
    return due.isPresent();
  }

  /**
   * Locks the booking, checks the account may take the action now, applies it and publishes its
   * event.
   */
  private BookingView transition(
      UUID accountId, UUID bookingId, BookingAction action, Change change) {
    limitLockWait();
    Booking booking;
    try {
      booking =
          bookings
              .findLockedById(bookingId)
              .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, NOT_FOUND));
    } catch (PessimisticLockingFailureException e) {
      throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, BUSY_BOOKING);
    }
    var by = booking.partyOf(accountId);
    if (by == null) {
      throw new ApiException(HttpStatus.NOT_FOUND, NOT_FOUND);
    }
    var now = clock.instant();
    var refusal =
        BookingLifecycle.refusal(
            booking.status(), booking.scheduledStart(), booking.scheduledEnd(), by, action, now);
    if (refusal.isPresent()) {
      var r = refusal.get();
      if (r.status() == HttpStatus.NOT_FOUND) {
        throw new ApiException(r.status(), r.message());
      }
      throw refused(r.status(), r.message(), booking);
    }
    var event = change.apply(booking, by, now);
    bookings.flush();
    events.publishEvent(event);
    return single(accountId, booking.snapshot());
  }

  /** A refusal that also says where the booking stands now, for a caller holding a stale copy. */
  private static ApiException refused(HttpStatus status, String message, Booking booking) {
    return new ApiException(
        status, message, Map.of(), Map.of("bookingStatus", booking.status().name()));
  }

  /** One transition's effect on a locked booking that the lifecycle has allowed. */
  @FunctionalInterface
  private interface Change {
    BookingEvent apply(Booking booking, BookingParty by, Instant now);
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
    return single(accountId, booking);
  }

  /**
   * The account's bookings, as customer or pro. Without a group: all of them, latest start first.
   * PAST comes latest first, the others soonest first; see {@link BookingGroup}. Lists never carry
   * a phone number.
   */
  @Transactional(readOnly = true)
  public Paging.Page<BookingView> list(UUID accountId, BookingGroup group, Paging paging) {
    var now = clock.instant();
    var soonest = Sort.by(Sort.Order.asc("scheduledStart"), Sort.Order.asc("id"));
    var latest = Sort.by(Sort.Order.desc("scheduledStart"), Sort.Order.desc("id"));
    var page =
        group == null
            ? bookings.findForParty(accountId, pageOf(paging, latest))
            : switch (group) {
              case OPEN -> bookings.findOpenForParty(accountId, pageOf(paging, soonest));
              case REQUESTED ->
                  bookings.findForPartyInStatus(
                      accountId, BookingStatus.REQUESTED, pageOf(paging, soonest));
              case UPCOMING ->
                  bookings.findUpcomingForParty(accountId, now, pageOf(paging, soonest));
              case TO_COMPLETE ->
                  bookings.findToCompleteForParty(accountId, now, pageOf(paging, soonest));
              case PAST -> bookings.findPastForParty(accountId, pageOf(paging, latest));
            };
    return paging.page(
        view(accountId, page.getContent().stream().map(Booking::snapshot).toList(), false),
        page.getTotalElements());
  }

  /** What a list of jobs shows about each booking: what was done and when. */
  @Transactional(readOnly = true)
  public Map<UUID, Job> jobs(Collection<UUID> bookingIds) {
    return bookings.findAllById(bookingIds).stream()
        .map(Booking::snapshot)
        .collect(
            Collectors.toMap(Snapshot::id, b -> new Job(b.service().title(), b.scheduledStart())));
  }

  private static PageRequest pageOf(Paging paging, Sort sort) {
    return PageRequest.of(paging.page(), paging.size(), sort);
  }

  /** One booking on its own, which is where the two people on it may see each other's number. */
  private BookingView single(UUID viewerId, Snapshot snapshot) {
    return view(viewerId, List.of(snapshot), true).getFirst();
  }

  /**
   * @param sharePhones whether the other person's number goes with a CONFIRMED booking, up to
   *     {@link #PHONES_SHARED_AFTER_END} past its end
   */
  private List<BookingView> view(UUID viewerId, List<Snapshot> snapshots, boolean sharePhones) {
    var now = clock.instant();
    var ids = new ArrayList<UUID>();
    snapshots.forEach(b -> {
      ids.add(b.customerId());
      ids.add(b.providerId());
    });
    var contacts = accounts.contacts(ids);
    var completed =
        snapshots.stream()
            .filter(b -> b.status() == BookingStatus.COMPLETED)
            .map(Snapshot::id)
            .toList();
    var reviewed =
        completed.isEmpty() ? Map.<UUID, BookingReview>of() : reviews.forBookings(completed);
    return snapshots.stream()
        .map(b -> {
          var by = b.customerId().equals(viewerId) ? BookingParty.CUSTOMER : BookingParty.PROVIDER;
          var review = reviewed.get(b.id());
          // Read from the account as it is now, and only while the job is on or just over: a
          // pro may never mark it completed.
          var shared =
              sharePhones
                  && b.status() == BookingStatus.CONFIRMED
                  && now.isBefore(b.scheduledEnd().plus(PHONES_SHARED_AFTER_END));
          var provider = contacts.get(b.providerId());
          var customer = contacts.get(b.customerId());
          return new BookingView(
              b,
              provider,
              customer.displayName(),
              shared && by == BookingParty.CUSTOMER ? provider.phone() : null,
              shared && by == BookingParty.PROVIDER ? customer.phone() : null,
              BookingLifecycle.allowed(b.status(), b.scheduledStart(), b.scheduledEnd(), by, now),
              review,
              by == BookingParty.CUSTOMER
                  && b.status() == BookingStatus.COMPLETED
                  && review == null,
              by == BookingParty.PROVIDER
                  && review != null
                  && !review.hidden()
                  && review.reply() == null);
        })
        .toList();
  }

  /** Caps how long this transaction waits for any row lock; the setting ends with it. */
  private void limitLockWait() {
    jdbc.sql("SELECT set_config('lock_timeout', :timeout, true)")
        .param("timeout", LOCK_TIMEOUT)
        .query(String.class)
        .single();
  }

  /**
   * Takes the customer's lock, then the pro's, each waiting at most {@link #LOCK_TIMEOUT}.
   *
   * @return the pro's terms, read under the lock
   */
  private BookingTermsService.ProviderTerms lock(UUID customerId, UUID providerId) {
    limitLockWait();
    try {
      if (!accounts.lockCustomerForBooking(customerId)) {
        throw new ApiException(HttpStatus.FORBIDDEN, CUSTOMERS_ONLY);
      }
      // Read under the lock: a suspension takes it too, so it is either seen here or waits for
      // this booking to commit.
      if (accounts.find(customerId).orElseThrow().suspended()) {
        throw new ApiException(HttpStatus.FORBIDDEN, "This account is suspended");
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

  /**
   * A booking with the names of the people on it, as they are now.
   *
   * @param providerPhone the pro's number, only for the customer of a single CONFIRMED booking
   * @param customerPhone the customer's number, only for the pro of a single CONFIRMED booking; may
   *     be unset there too, since customers needn't give one
   * @param actions what the account that asked may do to it right now
   * @param review the customer's review, or null
   * @param canReview the account that asked is the customer and may review it now
   * @param canReply the account that asked is the pro and may reply to the review now
   */
  public record BookingView(
      Snapshot booking,
      Contact provider,
      String customerName,
      String providerPhone,
      String customerPhone,
      List<BookingAction> actions,
      BookingReview review,
      boolean canReview,
      boolean canReply) {}

  public record Job(String serviceTitle, Instant scheduledStart) {}
}
