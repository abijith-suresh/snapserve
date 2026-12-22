-- A backstop for the booking service's lock: two live bookings for one pro can never share a start
-- time, even if a future code path forgets to take the lock. Overlaps with different starts still
-- rely on the lock, since an exclusion constraint on the time range would need btree_gist.
CREATE UNIQUE INDEX bookings_provider_active_start_key ON bookings (provider_id, scheduled_start)
    WHERE status IN ('REQUESTED', 'CONFIRMED');
