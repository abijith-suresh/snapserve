package com.snapserve.booking;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.http.HttpStatus;
import org.yaml.snakeyaml.Yaml;

/** The state machine on its own: every status, action, party and moment. */
class BookingLifecycleTest {

  static final Instant START = Instant.parse("2026-12-20T04:30:00Z");
  static final Instant END = START.plusSeconds(2 * 3600);

  /** Where "now" falls against the booking's time. */
  enum Moment {
    BEFORE_START(START.minusSeconds(60)),
    AT_START(START),
    DURING(START.plusSeconds(60)),
    AT_END(END),
    AFTER_END(END.plusSeconds(60));

    final Instant now;

    Moment(Instant now) {
      this.now = now;
    }
  }

  /** The only transitions the spec allows, written out by hand; everything else is refused. */
  record Allowed(BookingStatus status, BookingAction action, BookingParty by, Set<Moment> when) {}

  static final Set<Moment> BEFORE = Set.of(Moment.BEFORE_START);
  static final Set<Moment> ALWAYS = Set.of(Moment.values());
  static final Set<Moment> ENDED = Set.of(Moment.AT_END, Moment.AFTER_END);

  static final List<Allowed> ALLOWED =
      List.of(
          new Allowed(BookingStatus.REQUESTED, BookingAction.ACCEPT, BookingParty.PROVIDER, BEFORE),
          new Allowed(
              BookingStatus.REQUESTED, BookingAction.DECLINE, BookingParty.PROVIDER, BEFORE),
          new Allowed(BookingStatus.REQUESTED, BookingAction.CANCEL, BookingParty.CUSTOMER, BEFORE),
          new Allowed(BookingStatus.CONFIRMED, BookingAction.CANCEL, BookingParty.CUSTOMER, BEFORE),
          new Allowed(BookingStatus.CONFIRMED, BookingAction.CANCEL, BookingParty.PROVIDER, ALWAYS),
          new Allowed(
              BookingStatus.CONFIRMED, BookingAction.COMPLETE, BookingParty.PROVIDER, ENDED));

  static Stream<Arguments> everyCase() {
    var cases = new ArrayList<Arguments>();
    for (var status : BookingStatus.values()) {
      for (var action : BookingAction.values()) {
        for (var by : BookingParty.values()) {
          for (var moment : Moment.values()) {
            cases.add(Arguments.of(status, action, by, moment));
          }
        }
      }
    }
    return cases.stream();
  }

  @ParameterizedTest(name = "{2} {1} on {0} at {3}")
  @MethodSource("everyCase")
  void everyAllowedTransitionSucceedsAndEveryOtherIsRefused(
      BookingStatus status, BookingAction action, BookingParty by, Moment moment) {
    var allowed =
        ALLOWED.stream()
            .anyMatch(rule ->
                rule.status() == status
                    && rule.action() == action
                    && rule.by() == by
                    && rule.when().contains(moment));

    var refusal = BookingLifecycle.refusal(status, START, END, by, action, moment.now);

    if (allowed) {
      assertThat(refusal).isEmpty();
      assertThat(BookingLifecycle.allowed(status, START, END, by, moment.now)).contains(action);
    } else {
      // Pro-only actions don't exist for the customer whatever the status; the rest conflict.
      var expected =
          by == BookingParty.CUSTOMER && action != BookingAction.CANCEL
              ? HttpStatus.NOT_FOUND
              : HttpStatus.CONFLICT;
      assertThat(refusal)
          .hasValueSatisfying(r -> {
            assertThat(r.status()).isEqualTo(expected);
            assertThat(r.message()).isNotBlank();
          });
      assertThat(BookingLifecycle.allowed(status, START, END, by, moment.now))
          .doesNotContain(action);
    }
  }

  @Test
  void refusalsSayWhy() {
    assertThat(
            BookingLifecycle.refusal(
                BookingStatus.CANCELLED,
                START,
                END,
                BookingParty.PROVIDER,
                BookingAction.ACCEPT,
                Moment.BEFORE_START.now))
        .hasValueSatisfying(r ->
            assertThat(r.message())
                .isEqualTo("This booking was cancelled, so it can’t be accepted."));
    assertThat(
            BookingLifecycle.refusal(
                BookingStatus.REQUESTED,
                START,
                END,
                BookingParty.PROVIDER,
                BookingAction.CANCEL,
                Moment.BEFORE_START.now))
        .hasValueSatisfying(
            r -> assertThat(r.message()).isEqualTo(BookingLifecycle.DECLINE_INSTEAD));
    assertThat(
            BookingLifecycle.refusal(
                BookingStatus.REQUESTED,
                START,
                END,
                BookingParty.PROVIDER,
                BookingAction.ACCEPT,
                Moment.AT_START.now))
        .hasValueSatisfying(
            r -> assertThat(r.message()).isEqualTo(BookingLifecycle.TOO_LATE_TO_ANSWER));
    assertThat(
            BookingLifecycle.refusal(
                BookingStatus.CONFIRMED,
                START,
                END,
                BookingParty.CUSTOMER,
                BookingAction.CANCEL,
                Moment.DURING.now))
        .hasValueSatisfying(
            r -> assertThat(r.message()).isEqualTo(BookingLifecycle.TOO_LATE_TO_CANCEL));
    assertThat(
            BookingLifecycle.refusal(
                BookingStatus.CONFIRMED,
                START,
                END,
                BookingParty.PROVIDER,
                BookingAction.COMPLETE,
                Moment.DURING.now))
        .hasValueSatisfying(
            r -> assertThat(r.message()).isEqualTo(BookingLifecycle.TOO_EARLY_TO_COMPLETE));
  }

  @Test
  void onlyARequestStillUnansweredAtItsStartExpires() {
    for (var status : BookingStatus.values()) {
      for (var moment : Moment.values()) {
        var expected = status == BookingStatus.REQUESTED && moment != Moment.BEFORE_START;
        assertThat(BookingLifecycle.expires(status, START, moment.now))
            .as("%s at %s", status, moment)
            .isEqualTo(expected);
      }
    }
  }

  @Test
  void theExpiryJobRunsOftenEnoughToExpireARequestWithinAMinuteOfItsStart() throws Exception {
    assertThat(BookingExpiryJob.INTERVAL_SECONDS).isLessThanOrEqualTo(60);
    try (var yaml = getClass().getResourceAsStream("/application.yml")) {
      Map<String, Object> root = new Yaml().load(yaml);
      var app = (Map<?, ?>) root.get("app");
      var bookings = (Map<?, ?>) app.get("bookings");
      assertThat(((Number) bookings.get("expiry-check-seconds")).longValue())
          .isLessThanOrEqualTo(60);
    }
  }
}
