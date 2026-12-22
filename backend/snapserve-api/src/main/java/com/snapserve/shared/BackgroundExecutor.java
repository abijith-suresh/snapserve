package com.snapserve.shared;

import java.time.Duration;
import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * A small fixed pool with a bounded queue, for work that must not hold up a request. When the queue
 * is full the task is dropped with a warning, so a slow dependency can never pile up memory or
 * block callers. Each owner creates its own and closes it on shutdown; it is deliberately not a
 * bean, so it never stands in for Spring's application task executor.
 */
public final class BackgroundExecutor implements AutoCloseable {

  private static final Logger log = LoggerFactory.getLogger(BackgroundExecutor.class);
  private static final Duration DRAIN_TIMEOUT = Duration.ofSeconds(5);

  private final String name;
  private final ThreadPoolExecutor pool;

  public BackgroundExecutor(String name, int threads, int queueCapacity) {
    this.name = name;
    var next = new AtomicInteger(1);
    this.pool =
        new ThreadPoolExecutor(
            threads,
            threads,
            0,
            TimeUnit.MILLISECONDS,
            new ArrayBlockingQueue<>(queueCapacity),
            task -> {
              var thread = new Thread(task, name + "-" + next.getAndIncrement());
              thread.setDaemon(true);
              return thread;
            });
  }

  /** Runs the task soon on another thread, or drops it when the queue is full. Never throws. */
  public void execute(Runnable task) {
    try {
      pool.execute(task);
    } catch (RejectedExecutionException e) {
      log.warn("The {} queue is full or closed; a task was dropped", name);
    }
  }

  /** Stops taking work and waits briefly for what is queued. */
  @Override
  public void close() {
    pool.shutdown();
    try {
      if (!pool.awaitTermination(DRAIN_TIMEOUT.toMillis(), TimeUnit.MILLISECONDS)) {
        abandon();
      }
    } catch (InterruptedException e) {
      abandon();
      Thread.currentThread().interrupt();
    }
  }

  private void abandon() {
    var dropped = pool.shutdownNow().size();
    if (dropped > 0) {
      log.warn("The {} queue was abandoned at shutdown; {} tasks were dropped", name, dropped);
    }
  }
}
