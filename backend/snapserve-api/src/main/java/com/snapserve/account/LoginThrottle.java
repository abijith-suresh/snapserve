package com.snapserve.account;

import com.snapserve.shared.exception.TooManyRequestsException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/**
 * Throttles failed logins per account and per client IP, in memory (enough for one instance).
 *
 * <p>Each key keeps the timestamps of its recent failures. Reaching the limit inside the window
 * locks the key out for the lockout period. Unknown emails are counted like known ones and both
 * limits answer identically, so throttling never reveals whether an account exists. Each table is
 * an LRU map capped at {@code maxTrackedKeys}.
 */
@Component
class LoginThrottle {

  static final String MESSAGE = "Too many failed login attempts. Try again later.";

  private final LoginThrottleProperties properties;
  private final Clock clock;
  private final Tracker accounts;
  private final Tracker ips;
  private final String message;

  @Autowired
  LoginThrottle(LoginThrottleProperties properties, Clock clock) {
    this(properties, clock, MESSAGE);
  }

  /** A separate set of counters with its own refusal message, such as for reset requests. */
  LoginThrottle(LoginThrottleProperties properties, Clock clock, String message) {
    this.message = message;
    this.properties = properties;
    this.clock = clock;
    this.accounts = new Tracker(properties.maxFailuresPerAccount(), properties.maxTrackedKeys());
    this.ips = new Tracker(properties.maxFailuresPerIp(), properties.maxTrackedKeys());
  }

  /**
   * Reserves a login attempt before the password is checked. Reserving and counting happen under
   * one lock per table, so concurrent attempts cannot all slip past the limit while the slow
   * password check runs: failures plus attempts in flight never exceed it. Every successful
   * reservation must be settled with {@link #recordFailure}, {@link #recordSuccess} or {@link
   * #release}.
   *
   * @throws TooManyRequestsException while the account or the IP is locked out or fully reserved
   */
  void acquire(String account, String ip) {
    var now = clock.instant();
    var refused = accounts.tryAcquire(account, now, properties);
    if (refused.isEmpty()) {
      refused = ips.tryAcquire(ip, now, properties);
      if (refused.isPresent()) {
        accounts.release(account);
      }
    }
    if (refused.isPresent()) {
      throw new TooManyRequestsException(message, refused.get());
    }
  }

  /** Settles a reservation as a failed attempt. */
  void recordFailure(String account, String ip) {
    var now = clock.instant();
    accounts.recordFailure(account, now, properties);
    ips.recordFailure(ip, now, properties);
  }

  /** Settles a reservation as a success: the account's failures are cleared; the IP's stand. */
  void recordSuccess(String account, String ip) {
    accounts.clear(account);
    ips.release(ip);
  }

  /** Gives a reservation back when the attempt ended without a verdict (an unexpected error). */
  void release(String account, String ip) {
    accounts.release(account);
    ips.release(ip);
  }

  /** Lifts the account's lockout and forgets its failures, outside any login attempt. */
  void forget(String account) {
    accounts.forget(account);
  }

  private static final class Entry {
    final Deque<Instant> failures = new ArrayDeque<>();
    int pending;
    Instant lockedUntil;
  }

  private static final class Tracker {

    private final int limit;
    private final Map<String, Entry> entries;

    Tracker(int limit, int maxKeys) {
      this.limit = limit;
      this.entries =
          new LinkedHashMap<>(16, 0.75f, true) {
            @Override
            protected boolean removeEldestEntry(Map.Entry<String, Entry> eldest) {
              return size() > maxKeys;
            }
          };
    }

    /** Empty when an attempt was reserved; otherwise how long the caller must wait. */
    synchronized Optional<Duration> tryAcquire(
        String key, Instant now, LoginThrottleProperties props) {
      var entry = entries.computeIfAbsent(key, k -> new Entry());
      if (entry.lockedUntil != null) {
        if (entry.lockedUntil.isAfter(now)) {
          return Optional.of(Duration.between(now, entry.lockedUntil));
        }
        entry.lockedUntil = null;
      }
      prune(entry, now, props);
      if (entry.failures.size() + entry.pending >= limit) {
        // In-flight attempts may still fail and lock the key, so wait out a full lockout.
        return Optional.of(props.lockout());
      }
      entry.pending++;
      return Optional.empty();
    }

    synchronized void recordFailure(String key, Instant now, LoginThrottleProperties props) {
      var entry = entries.computeIfAbsent(key, k -> new Entry());
      if (entry.pending > 0) {
        entry.pending--;
      }
      prune(entry, now, props);
      entry.failures.addLast(now);
      if (entry.failures.size() >= limit) {
        entry.failures.clear();
        entry.lockedUntil = now.plus(props.lockout());
      }
    }

    synchronized void release(String key) {
      var entry = entries.get(key);
      if (entry != null && entry.pending > 0) {
        entry.pending--;
      }
    }

    synchronized void clear(String key) {
      var entry = entries.get(key);
      if (entry == null) {
        return;
      }
      entry.failures.clear();
      entry.lockedUntil = null;
      if (entry.pending > 0) {
        entry.pending--;
      }
      if (entry.pending == 0) {
        entries.remove(key);
      }
    }

    synchronized void forget(String key) {
      var entry = entries.get(key);
      if (entry == null) {
        return;
      }
      entry.failures.clear();
      entry.lockedUntil = null;
      if (entry.pending == 0) {
        entries.remove(key);
      }
    }

    private static void prune(Entry entry, Instant now, LoginThrottleProperties props) {
      var cutoff = now.minus(props.window());
      while (!entry.failures.isEmpty() && !entry.failures.peekFirst().isAfter(cutoff)) {
        entry.failures.removeFirst();
      }
    }
  }
}
