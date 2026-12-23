package com.snapserve.demo;

import com.snapserve.booking.BookingCancelled;
import com.snapserve.booking.BookingCompleted;
import com.snapserve.booking.BookingConfirmed;
import com.snapserve.booking.BookingDeclined;
import com.snapserve.booking.BookingEvent;
import com.snapserve.booking.BookingExpired;
import com.snapserve.booking.BookingParty;
import com.snapserve.booking.BookingRequested;
import com.snapserve.booking.BookingService;
import com.snapserve.booking.BookingService.BookingView;
import com.snapserve.demo.DemoData.Approval;
import com.snapserve.demo.DemoData.Customer;
import com.snapserve.demo.DemoData.Job;
import com.snapserve.demo.DemoData.Offer;
import com.snapserve.demo.DemoData.Pro;
import com.snapserve.demo.DemoData.State;
import com.snapserve.notification.NotificationService;
import com.snapserve.review.ReviewPosted;
import com.snapserve.shared.SchedulingProperties;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.BiConsumer;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.annotation.Profile;
import org.springframework.context.event.EventListener;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Fills an empty marketplace with demo pros, customers, bookings and reviews, under the {@code
 * demo} profile only.
 *
 * <p>This writes other modules' tables with plain SQL, which nothing else may do. A marketplace
 * with a history can't be built through their services: they refuse bookings in the past and give
 * no way to back-date one. It therefore lives apart from them, only ever inserts, and publishes no
 * domain events, so seeding sends no mail. The demo logins' in-app notifications are written by the
 * notification module, in its own wording. The database constraints still apply, and tests check
 * the result against the booking rules.
 *
 * <p>It seeds only while there are no customer or pro accounts, so it never touches data a person
 * made, and a restart changes nothing (dates stay where the first seeding put them). It runs in one
 * transaction under an advisory lock, so a failure leaves nothing behind and two instances starting
 * together seed once. It waits for {@link ApplicationReadyEvent}, after the startup runners, so the
 * first admin from {@code ADMIN_EMAIL} is created as usual: an admin that already existed would
 * stop it.
 */
@Component
@Profile("demo")
class DemoSeeder {

  private static final Logger log = LoggerFactory.getLogger(DemoSeeder.class);

  /** Any fixed number; it only has to be the same in every instance. */
  private static final long LOCK_KEY = 0x534e_4150_4445_4d4fL;

  /** How many notifications each demo login starts with, and how many of those are unread. */
  static final int NEWS = 5;

  static final int UNREAD_NEWS = 2;

  private final JdbcClient jdbc;
  private final BookingService bookings;
  private final NotificationService notifications;
  private final PasswordEncoder passwordEncoder;
  private final SchedulingProperties scheduling;
  private final Clock clock;
  private final TransactionTemplate transaction;

  DemoSeeder(
      JdbcClient jdbc,
      BookingService bookings,
      NotificationService notifications,
      PasswordEncoder passwordEncoder,
      SchedulingProperties scheduling,
      Clock clock,
      PlatformTransactionManager transactionManager) {
    this.jdbc = jdbc;
    this.bookings = bookings;
    this.notifications = notifications;
    this.passwordEncoder = passwordEncoder;
    this.scheduling = scheduling;
    this.clock = clock;
    this.transaction = new TransactionTemplate(transactionManager);
  }

  @EventListener(ApplicationReadyEvent.class)
  void onReady() {
    seed();
    if (exists("SELECT 1 FROM accounts WHERE email LIKE '%@demo.snapserve.test'")) {
      log.warn(
          "DEMO ACCOUNTS ARE ACTIVE ({}, {}, {}) with a password published in the README. Never run"
              + " the demo profile on a public deployment.",
          DemoData.CUSTOMER_LOGIN,
          DemoData.PRO_LOGIN,
          DemoData.ADMIN_LOGIN);
    }
  }

  /**
   * @return false, writing nothing, when the database already has customers or pros
   * @throws IllegalStateException when seeding fails; nothing is saved
   */
  boolean seed() {
    try {
      return transaction.execute(status -> {
        // Held until commit: a second instance waits here, then sees the first one's accounts.
        jdbc.sql("SELECT pg_advisory_xact_lock(:key)")
            .param("key", LOCK_KEY)
            .query((rs, n) -> 0)
            .single();
        if (exists("SELECT 1 FROM accounts WHERE role IN ('CUSTOMER', 'PROVIDER')")) {
          log.info(
              "The database already has customers or pros, so no demo data was added. To start"
                  + " over, delete the database (docker compose down -v) and start again.");
          return false;
        }
        new Seeding().run();
        log.info(
            "Seeded demo data: {} pros, {} customers, {} bookings",
            DemoData.PROS.size(),
            DemoData.CUSTOMERS.size(),
            DemoData.JOBS.size());
        return true;
      });
    } catch (RuntimeException e) {
      throw new IllegalStateException(
          "Demo data could not be seeded and nothing was saved. Fix the cause below, or start"
              + " without the demo profile.",
          e);
    }
  }

  private boolean exists(String query) {
    return jdbc.sql("SELECT EXISTS (" + query + ")").query(Boolean.class).single();
  }

  /** One run's state: the moment it happens at and the ids it has written. */
  private class Seeding {

    private final Instant now = clock.instant().truncatedTo(ChronoUnit.SECONDS);
    private final DemoSchedule schedule = new DemoSchedule(scheduling.zone(), now);
    private final String passwordHash = passwordEncoder.encode(DemoData.PASSWORD);
    private final Map<String, UUID> accounts = new HashMap<>();
    private final Map<String, List<UUID>> offerings = new HashMap<>();
    private final Map<String, Pro> pros =
        DemoData.PROS.stream().collect(Collectors.toMap(Pro::email, pro -> pro));
    private final Map<String, Customer> customers =
        DemoData.CUSTOMERS.stream().collect(Collectors.toMap(Customer::email, c -> c));
    private final Map<String, City> cities =
        jdbc
            .sql("SELECT id, slug, name FROM cities")
            .query((rs, n) ->
                new City(
                    rs.getObject("id", UUID.class), rs.getString("slug"), rs.getString("name")))
            .list()
            .stream()
            .collect(Collectors.toMap(City::slug, city -> city));
    private final Map<String, Category> categories =
        jdbc
            .sql("SELECT id, slug, name FROM categories")
            .query((rs, n) ->
                new Category(
                    rs.getObject("id", UUID.class), rs.getString("slug"), rs.getString("name")))
            .list()
            .stream()
            .collect(Collectors.toMap(Category::slug, category -> category));
    private final List<News> news = new ArrayList<>();
    private UUID admin;

    void run() {
      admin = admin();
      for (int i = 0; i < DemoData.CUSTOMERS.size(); i++) {
        customer(i, DemoData.CUSTOMERS.get(i));
      }
      for (int i = 0; i < DemoData.PROS.size(); i++) {
        pro(i, DemoData.PROS.get(i));
      }
      for (int i = 0; i < DemoData.JOBS.size(); i++) {
        booking(i, DemoData.JOBS.get(i));
      }
      notifyLogin(DemoData.CUSTOMER_LOGIN);
      notifyLogin(DemoData.PRO_LOGIN);
    }

    /** The newest few things that happened to the login's bookings, the latest still unread. */
    private void notifyLogin(String email) {
      var recipient = accounts.get(email);
      var latest =
          news.stream()
              .filter(item -> item.recipient().equals(recipient))
              .sorted(Comparator.comparing(News::happened).reversed())
              .limit(NEWS)
              .toList();
      for (int i = 0; i < latest.size(); i++) {
        var item = latest.get(i);
        item.write().accept(bookings.get(recipient, item.bookingId()), i >= UNREAD_NEWS);
      }
    }

    /** Remembers who would have been told of the latest thing that happened to a booking. */
    private void remember(
        State state,
        UUID booking,
        UUID customer,
        UUID pro,
        Instant start,
        String reason,
        Instant happened) {
      BookingEvent event =
          switch (state) {
            case REQUESTED -> new BookingRequested(booking, customer, pro, start);
            case CONFIRMED -> new BookingConfirmed(booking, customer, pro, start);
            case DECLINED -> new BookingDeclined(booking, customer, pro, start, reason);
            case CANCELLED_BY_CUSTOMER ->
                new BookingCancelled(booking, customer, pro, start, BookingParty.CUSTOMER, reason);
            case CANCELLED_BY_PRO ->
                new BookingCancelled(booking, customer, pro, start, BookingParty.PROVIDER, reason);
            case EXPIRED -> new BookingExpired(booking, customer, pro, start);
            case COMPLETED -> new BookingCompleted(booking, customer, pro, start);
          };
      // Both sides are candidates; the notification module writes only for those it's news to.
      for (var recipient : List.of(customer, pro)) {
        if (event.actor().filter(by -> by == partyOf(recipient, customer)).isEmpty()) {
          news.add(
              new News(
                  recipient,
                  booking,
                  happened,
                  (view, read) ->
                      notifications.recordPast(event, view, recipient, happened, read)));
        }
      }
    }

    /**
     * The demo admin, beside any admin from ADMIN_EMAIL. When ADMIN_EMAIL is the demo admin's own
     * address, that account is used as it is, keeping the operator's password.
     */
    private UUID admin() {
      var existing =
          jdbc.sql("SELECT id FROM accounts WHERE email = :email AND role = 'ADMIN'")
              .param("email", DemoData.ADMIN_LOGIN)
              .query(UUID.class)
              .optional();
      return existing.orElseGet(
          () -> account(DemoData.ADMIN_LOGIN, "ADMIN", DemoData.ADMIN_NAME, null, daysAgo(720, 0)));
    }

    private void customer(int index, Customer customer) {
      var joined = daysAgo(400 - index * 17, index);
      var id = account(customer.email(), "CUSTOMER", customer.name(), phone(100 + index), joined);
      var saved = customer.savedAddress();
      insert(
          """
          INSERT INTO customer_profiles (account_id, address_line1, address_line2, address_city,
              address_postal_code, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?)
          """,
          id,
          saved ? customer.line1() : null,
          saved ? customer.line2() : null,
          saved ? cities.get(customer.city()).name() : null,
          saved ? customer.postalCode() : null,
          at(joined),
          at(joined));
    }

    private void pro(int index, Pro pro) {
      var joined = daysAgo(pro.joinedDaysAgo(), index);
      var setUp = joined.plus(Duration.ofHours(3));
      var id = account(pro.email(), "PROVIDER", pro.name(), phone(200 + index), joined);
      var decided = joined.plus(Duration.ofDays(5));
      // A decision made since joining, and never later than now.
      var approved = pro.approval() == Approval.APPROVED ? earlier(decided, now) : null;
      var sentBack = pro.approval() == Approval.SENT_BACK ? earlier(decided, now) : null;
      insert(
          """
          INSERT INTO provider_profiles (account_id, headline, bio, years_experience,
              onboarding_completed_at, approved_at, approved_by, sent_back_at, sent_back_by,
              sent_back_reason, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          """,
          id,
          pro.headline(),
          pro.bio(),
          pro.years(),
          at(setUp),
          at(approved),
          approved == null ? null : admin,
          at(sentBack),
          sentBack == null ? null : admin,
          sentBack == null ? null : DemoData.SENT_BACK_REASON,
          at(joined),
          at(latest(setUp, approved, sentBack)));
      insert(
          "INSERT INTO provider_cities (provider_id, city_id) VALUES (?, ?)",
          id,
          cities.get(pro.city()).id());
      for (var range : pro.hours()) {
        insert(
            "INSERT INTO working_hours (provider_id, day_of_week, start_time, end_time)"
                + " VALUES (?, ?, ?, ?)",
            id,
            range.dayOfWeek(),
            range.start(),
            range.end());
      }
      offerings.put(pro.email(), pro.offers().stream().map(o -> offering(id, o, setUp)).toList());
    }

    private UUID offering(UUID pro, Offer offer, Instant created) {
      var id = UUID.randomUUID();
      insert(
          """
          INSERT INTO service_offerings (id, provider_id, category_id, title, description,
              pricing_type, price, duration_minutes, minimum_duration_minutes, active, created_at,
              updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          """,
          id,
          pro,
          categories.get(offer.category()).id(),
          offer.title(),
          offer.description(),
          offer.hourly() ? "HOURLY" : "FIXED",
          BigDecimal.valueOf(offer.price()),
          offer.hourly() ? null : offer.minutes(),
          offer.hourly() ? offer.minutes() : null,
          offer.active(),
          at(created),
          at(created));
      return id;
    }

    private void booking(int index, Job job) {
      var pro = pros.get(job.pro());
      var customer = customers.get(job.customer());
      var offer = pro.offers().get(job.offer());
      var minutes = job.minutes() == 0 ? offer.minutes() : job.minutes();
      var start =
          schedule.place(
              job.pro(),
              job.customer(),
              pro.hours(),
              job.day(),
              LocalTime.parse(job.at()),
              minutes);
      var end = start.plusSeconds(minutes * 60L);
      var price =
          offer.hourly()
              ? BigDecimal.valueOf(offer.price())
                  .multiply(BigDecimal.valueOf(minutes))
                  .divide(BigDecimal.valueOf(60), 2, RoundingMode.HALF_UP)
              : BigDecimal.valueOf(offer.price());

      // Asked one to five days ahead, or a few hours ago for a job further off than that.
      var asked =
          earlier(
              start.minus(Duration.ofHours(27 + index % 5 * 22)),
              now.minus(Duration.ofHours(2 + index % 30)));
      // Whatever happened next happened after that, before both now and the start.
      var window = Duration.between(asked, earlier(now, start));
      var answered = asked.plus(window.dividedBy(4));
      var calledOff = asked.plus(window.dividedBy(2));

      var state = job.state();
      var confirmed =
          state == State.CONFIRMED
                  || state == State.COMPLETED
                  || state == State.CANCELLED_BY_PRO
                  // Every other cancellation by a customer was of a job already accepted.
                  || (state == State.CANCELLED_BY_CUSTOMER && job.day() < 0)
              ? answered
              : null;
      var declined = state == State.DECLINED ? answered : null;
      var cancelled =
          state == State.CANCELLED_BY_CUSTOMER || state == State.CANCELLED_BY_PRO
              ? calledOff
              : null;
      var expired = state == State.EXPIRED ? start.plusSeconds(20) : null;
      var completed = state == State.COMPLETED ? end.plus(Duration.ofMinutes(15)) : null;
      var changes =
          (confirmed == null ? 0 : 1)
              + (declined == null && cancelled == null && expired == null ? 0 : 1)
              + (completed == null ? 0 : 1);
      var updated = latest(asked, confirmed, declined, cancelled, expired, completed);

      var id = UUID.randomUUID();
      var proId = accounts.get(job.pro());
      var customerId = accounts.get(job.customer());
      var category = categories.get(offer.category());
      insert(
          """
          INSERT INTO bookings (id, customer_id, provider_id, offering_id, status, scheduled_start,
              scheduled_end, offering_title, category_slug, category_name, pricing_type, unit_price,
              duration_minutes, agreed_price, currency, service_address_line1,
              service_address_line2, service_city, service_postal_code, customer_note,
              decline_note, cancellation_reason, cancelled_by, confirmed_at, declined_at,
              cancelled_at, expired_at, completed_at, version, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'INR', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?,
              ?, ?, ?, ?, ?, ?)
          """,
          id,
          customerId,
          proId,
          offerings.get(job.pro()).get(job.offer()),
          status(state),
          at(start),
          at(end),
          offer.title(),
          category.slug(),
          category.name(),
          offer.hourly() ? "HOURLY" : "FIXED",
          BigDecimal.valueOf(offer.price()),
          minutes,
          price,
          customer.line1(),
          customer.line2(),
          cities.get(customer.city()).name(),
          customer.postalCode(),
          job.note(),
          declined == null ? null : job.reason(),
          cancelled == null ? null : job.reason(),
          cancelled == null ? null : state == State.CANCELLED_BY_PRO ? "PROVIDER" : "CUSTOMER",
          at(confirmed),
          at(declined),
          at(cancelled),
          at(expired),
          at(completed),
          changes,
          at(asked),
          at(updated));
      remember(state, id, customerId, proId, start, job.reason(), updated);
      if (job.review() != null) {
        review(index, job, id, customerId, proId, completed);
      }
    }

    private void review(
        int index, Job job, UUID booking, UUID customer, UUID pro, Instant completed) {
      var review = job.review();
      var written = earlier(completed.plus(Duration.ofHours(2 + index % 20)), now);
      var hidden = review.hidden() ? earlier(written.plus(Duration.ofDays(1)), now) : null;
      var id = UUID.randomUUID();
      insert(
          """
          INSERT INTO reviews (id, booking_id, customer_id, provider_id, rating, comment,
              hidden_at, hidden_by, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          """,
          id,
          booking,
          customer,
          pro,
          review.rating(),
          review.comment(),
          at(hidden),
          hidden == null ? null : admin,
          at(written),
          at(hidden == null ? written : hidden));
      if (hidden == null) {
        var posted = new ReviewPosted(id, booking, customer, pro, review.rating());
        news.add(
            new News(
                pro,
                booking,
                written,
                (view, read) -> notifications.recordPast(posted, view, pro, written, read)));
      }
      if (review.reply() != null) {
        var replied = earlier(written.plus(Duration.ofHours(5)), now);
        insert(
            "INSERT INTO review_replies (review_id, provider_id, body, created_at, updated_at)"
                + " VALUES (?, ?, ?, ?, ?)",
            id,
            pro,
            review.reply(),
            at(replied),
            at(replied));
      }
    }

    private UUID account(String email, String role, String name, String phone, Instant joined) {
      var id = UUID.randomUUID();
      insert(
          "INSERT INTO accounts (id, email, password_hash, role, display_name, phone, created_at,"
              + " updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
          id,
          email,
          passwordHash,
          role,
          name,
          phone,
          at(joined),
          at(joined));
      accounts.put(email, id);
      return id;
    }

    private void insert(String sql, Object... values) {
      jdbc.sql(sql).params(values).update();
    }

    private Instant daysAgo(int days, int spread) {
      return now.minus(Duration.ofDays(days)).minus(Duration.ofMinutes(47L * spread));
    }
  }

  private static BookingParty partyOf(UUID recipient, UUID customer) {
    return recipient.equals(customer) ? BookingParty.CUSTOMER : BookingParty.PROVIDER;
  }

  private static String status(State state) {
    return switch (state) {
      case CANCELLED_BY_CUSTOMER, CANCELLED_BY_PRO -> "CANCELLED";
      default -> state.name();
    };
  }

  /** Made-up numbers in one obviously artificial block. */
  private static String phone(int suffix) {
    return "+91 90000 00" + suffix;
  }

  private static Instant earlier(Instant a, Instant b) {
    return a.isBefore(b) ? a : b;
  }

  private static Instant latest(Instant first, Instant... rest) {
    var latest = first;
    for (var next : rest) {
      if (next != null && next.isAfter(latest)) {
        latest = next;
      }
    }
    return latest;
  }

  private static Object at(Instant instant) {
    return instant == null ? null : instant.atOffset(ZoneOffset.UTC);
  }

  /**
   * Something a login would have been told of.
   *
   * @param write stores the notification, given the recipient's view of the booking and whether
   *     they have read it
   */
  private record News(
      UUID recipient, UUID bookingId, Instant happened, BiConsumer<BookingView, Boolean> write) {}

  private record City(UUID id, String slug, String name) {}

  private record Category(UUID id, String slug, String name) {}
}
