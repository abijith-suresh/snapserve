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

  LoginThrottle(LoginThrottleProperties properties, Clock clock) {
    this.properties = properties;
    this.clock = clock;
    this.accounts = new Tracker(properties.maxFailuresPerAccount(), properties.maxTrackedKeys());
    this.ips = new Tracker(properties.maxFailuresPerIp(), properties.maxTrackedKeys());
  }

  /**
   * @throws TooManyRequestsException while the account or the IP is locked out
   */
  void check(String account, String ip) {
    var now = clock.instant();
    var wait = longest(accounts.lockRemaining(account, now), ips.lockRemaining(ip, now));
    if (wait.isPresent()) {
      throw new TooManyRequestsException(MESSAGE, wait.get());
    }
  }

  void recordFailure(String account, String ip) {
    var now = clock.instant();
    accounts.recordFailure(account, now, properties);
    ips.recordFailure(ip, now, properties);
  }

  /** A successful login clears the account's failures; the IP's count stands. */
  void recordSuccess(String account) {
    accounts.reset(account);
  }

  private static Optional<Duration> longest(Optional<Duration> a, Optional<Duration> b) {
    if (a.isPresent() && b.isPresent()) {
      return a.get().compareTo(b.get()) >= 0 ? a : b;
    }
    return a.isPresent() ? a : b;
  }

  private static final class Entry {
    final Deque<Instant> failures = new ArrayDeque<>();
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

    synchronized Optional<Duration> lockRemaining(String key, Instant now) {
      var entry = entries.get(key);
      if (entry == null || entry.lockedUntil == null) {
        return Optional.empty();
      }
      if (!entry.lockedUntil.isAfter(now)) {
        entries.remove(key);
        return Optional.empty();
      }
      return Optional.of(Duration.between(now, entry.lockedUntil));
    }

    synchronized void recordFailure(String key, Instant now, LoginThrottleProperties props) {
      var entry = entries.computeIfAbsent(key, k -> new Entry());
      if (entry.lockedUntil != null && entry.lockedUntil.isAfter(now)) {
        return;
      }
      entry.lockedUntil = null;
      var cutoff = now.minus(props.window());
      while (!entry.failures.isEmpty() && !entry.failures.peekFirst().isAfter(cutoff)) {
        entry.failures.removeFirst();
      }
      entry.failures.addLast(now);
      if (entry.failures.size() >= limit) {
        entry.failures.clear();
        entry.lockedUntil = now.plus(props.lockout());
      }
    }

    synchronized void reset(String key) {
      entries.remove(key);
    }
  }
}
