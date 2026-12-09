-- SnapServe v1 baseline. Nothing was deployed before this; from here on migrations are additive.
--
-- Conventions:
-- - No extensions: runs on managed Postgres 17 as-is. gen_random_uuid() is core since Postgres 13.
-- - Times are timestamptz (UTC); working hours are wall-clock TIME in the deployment time zone.
-- - updated_at is maintained by the application, not by triggers.
-- - Accounts are suspended, never deleted, in v1. Session and owned rows cascade from their
--   account; history (bookings, reviews) uses the default NO ACTION, so an account with history
--   cannot be deleted by accident.

-- ---------------------------------------------------------------------------------------------
-- Accounts and sessions
-- ---------------------------------------------------------------------------------------------

-- Name, phone and photo live here because every role has them; role-specific data lives in
-- customer_profiles / provider_profiles.
CREATE TABLE accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email VARCHAR(320) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(16) NOT NULL,
    display_name VARCHAR(120) NOT NULL,
    phone VARCHAR(32),
    photo_media_id UUID,
    suspended_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT accounts_role_check CHECK (role IN ('CUSTOMER', 'PROVIDER', 'ADMIN')),
    -- Target of the (account_id, account_role) foreign keys that pin profiles to a role.
    CONSTRAINT accounts_id_role_key UNIQUE (id, role)
);

CREATE UNIQUE INDEX accounts_email_lower_key ON accounts (lower(email));

CREATE TABLE refresh_token_families (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    user_agent VARCHAR(512),
    ip_address VARCHAR(45),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_used_at TIMESTAMPTZ,
    revoked_at TIMESTAMPTZ,
    revoked_reason VARCHAR(32),
    CONSTRAINT refresh_token_families_revoked_check CHECK (
        revoked_reason IS NULL OR revoked_at IS NOT NULL
    )
);

CREATE INDEX refresh_token_families_account_idx ON refresh_token_families (account_id)
    WHERE revoked_at IS NULL;

-- One row per issued refresh token. Rotation sets rotated_at and replaced_by_id; presenting a
-- rotated token again is reuse and revokes the whole family.
CREATE TABLE refresh_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    family_id UUID NOT NULL REFERENCES refresh_token_families (id) ON DELETE CASCADE,
    token_hash VARCHAR(128) NOT NULL,
    issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL,
    rotated_at TIMESTAMPTZ,
    replaced_by_id UUID REFERENCES refresh_tokens (id) ON DELETE SET NULL,
    CONSTRAINT refresh_tokens_token_hash_key UNIQUE (token_hash),
    CONSTRAINT refresh_tokens_expiry_check CHECK (expires_at > issued_at),
    CONSTRAINT refresh_tokens_replaced_check CHECK (replaced_by_id IS NULL OR rotated_at IS NOT NULL)
);

CREATE INDEX refresh_tokens_family_idx ON refresh_tokens (family_id);
CREATE INDEX refresh_tokens_expires_idx ON refresh_tokens (expires_at);

CREATE TABLE password_reset_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    token_hash VARCHAR(128) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL,
    used_at TIMESTAMPTZ,
    CONSTRAINT password_reset_tokens_token_hash_key UNIQUE (token_hash),
    CONSTRAINT password_reset_tokens_expiry_check CHECK (expires_at > created_at)
);

CREATE INDEX password_reset_tokens_account_idx ON password_reset_tokens (account_id);
CREATE INDEX password_reset_tokens_expires_idx ON password_reset_tokens (expires_at);

-- ---------------------------------------------------------------------------------------------
-- Media
-- ---------------------------------------------------------------------------------------------

CREATE TABLE media (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_account_id UUID NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    storage_key VARCHAR(255) NOT NULL,
    content_type VARCHAR(100) NOT NULL,
    size_bytes BIGINT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT media_storage_key_key UNIQUE (storage_key),
    CONSTRAINT media_content_type_check CHECK (
        content_type IN ('image/jpeg', 'image/png', 'image/webp')
    ),
    -- Uploads are capped at 5 MiB.
    CONSTRAINT media_size_check CHECK (size_bytes BETWEEN 1 AND 5242880),
    -- Target of the (photo_media_id, id) FK from accounts.
    CONSTRAINT media_id_owner_key UNIQUE (id, owner_account_id)
);

CREATE INDEX media_owner_idx ON media (owner_account_id);

-- An account's photo must be media it owns. Deleting the media clears only photo_media_id.
ALTER TABLE accounts
    ADD CONSTRAINT accounts_photo_media_fkey
    FOREIGN KEY (photo_media_id, id) REFERENCES media (id, owner_account_id)
    ON DELETE SET NULL (photo_media_id);

CREATE INDEX accounts_photo_media_idx ON accounts (photo_media_id) WHERE photo_media_id IS NOT NULL;

-- ---------------------------------------------------------------------------------------------
-- Catalog (admin-managed reference data)
-- ---------------------------------------------------------------------------------------------

CREATE TABLE categories (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug VARCHAR(64) NOT NULL,
    name VARCHAR(80) NOT NULL,
    description VARCHAR(200),
    sort_order INTEGER NOT NULL DEFAULT 0,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT categories_slug_key UNIQUE (slug),
    CONSTRAINT categories_slug_format_check CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);

CREATE UNIQUE INDEX categories_name_lower_key ON categories (lower(name));

CREATE TABLE cities (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    slug VARCHAR(64) NOT NULL,
    name VARCHAR(80) NOT NULL,
    state VARCHAR(80),
    sort_order INTEGER NOT NULL DEFAULT 0,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT cities_slug_key UNIQUE (slug),
    CONSTRAINT cities_slug_format_check CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$')
);

CREATE UNIQUE INDEX cities_name_lower_key ON cities (lower(name));

INSERT INTO categories (id, slug, name, description, sort_order) VALUES
    ('10000000-0000-4000-8000-000000000001', 'plumbing', 'Plumbing',
        'Leaks, taps, drains, fittings', 10),
    ('10000000-0000-4000-8000-000000000002', 'electrical', 'Electrical',
        'Wiring, switches, lights, fans', 20),
    ('10000000-0000-4000-8000-000000000003', 'cleaning', 'Cleaning',
        'Deep cleans, kitchens, bathrooms', 30),
    ('10000000-0000-4000-8000-000000000004', 'gardening', 'Gardening',
        'Lawns, pruning, balcony plants', 40),
    ('10000000-0000-4000-8000-000000000005', 'painting', 'Painting',
        'Rooms, touch-ups, waterproofing', 50),
    ('10000000-0000-4000-8000-000000000006', 'appliance-repair', 'Appliance repair',
        'ACs, fridges, washing machines', 60),
    ('10000000-0000-4000-8000-000000000007', 'carpentry', 'Carpentry',
        'Furniture, doors, shelves', 70),
    ('10000000-0000-4000-8000-000000000008', 'pest-control', 'Pest control',
        'Termites, cockroaches, mosquitoes', 80);

INSERT INTO cities (id, slug, name, state, sort_order) VALUES
    ('20000000-0000-4000-8000-000000000001', 'bengaluru', 'Bengaluru', 'Karnataka', 10),
    ('20000000-0000-4000-8000-000000000002', 'chennai', 'Chennai', 'Tamil Nadu', 20),
    ('20000000-0000-4000-8000-000000000003', 'delhi', 'Delhi', 'Delhi', 30),
    ('20000000-0000-4000-8000-000000000004', 'hyderabad', 'Hyderabad', 'Telangana', 40),
    ('20000000-0000-4000-8000-000000000005', 'kochi', 'Kochi', 'Kerala', 50),
    ('20000000-0000-4000-8000-000000000006', 'mumbai', 'Mumbai', 'Maharashtra', 60),
    ('20000000-0000-4000-8000-000000000007', 'pune', 'Pune', 'Maharashtra', 70);

-- ---------------------------------------------------------------------------------------------
-- Profiles
-- ---------------------------------------------------------------------------------------------

-- account_role is constant; with the composite FK it guarantees a profile only ever belongs to an
-- account of the matching role, and blocks changing the role of an account that has a profile.
-- Sign-up creates the profile row together with the account.
CREATE TABLE customer_profiles (
    account_id UUID PRIMARY KEY,
    account_role VARCHAR(16) NOT NULL DEFAULT 'CUSTOMER',
    address_line1 VARCHAR(200),
    address_line2 VARCHAR(200),
    address_city VARCHAR(80),
    address_postal_code VARCHAR(16),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT customer_profiles_role_check CHECK (account_role = 'CUSTOMER'),
    CONSTRAINT customer_profiles_account_fkey FOREIGN KEY (account_id, account_role)
        REFERENCES accounts (id, role) ON DELETE CASCADE
);

CREATE TABLE provider_profiles (
    account_id UUID PRIMARY KEY,
    account_role VARCHAR(16) NOT NULL DEFAULT 'PROVIDER',
    headline VARCHAR(160),
    bio TEXT,
    years_experience INTEGER,
    onboarding_completed_at TIMESTAMPTZ,
    verified_at TIMESTAMPTZ,
    verified_by UUID REFERENCES accounts (id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT provider_profiles_role_check CHECK (account_role = 'PROVIDER'),
    CONSTRAINT provider_profiles_account_fkey FOREIGN KEY (account_id, account_role)
        REFERENCES accounts (id, role) ON DELETE CASCADE,
    CONSTRAINT provider_profiles_years_experience_check CHECK (
        years_experience IS NULL OR years_experience BETWEEN 0 AND 80
    ),
    CONSTRAINT provider_profiles_verified_check CHECK (verified_by IS NULL OR verified_at IS NOT NULL)
);

-- Admin review queue: pros not verified yet.
CREATE INDEX provider_profiles_unverified_idx ON provider_profiles (created_at)
    WHERE verified_at IS NULL;

CREATE TABLE provider_cities (
    provider_id UUID NOT NULL REFERENCES provider_profiles (account_id) ON DELETE CASCADE,
    city_id UUID NOT NULL REFERENCES cities (id),
    PRIMARY KEY (provider_id, city_id)
);

CREATE INDEX provider_cities_city_idx ON provider_cities (city_id, provider_id);

-- ---------------------------------------------------------------------------------------------
-- Offerings and working hours
-- ---------------------------------------------------------------------------------------------

-- price is the fixed price for FIXED and the hourly rate for HOURLY. FIXED needs duration_minutes,
-- HOURLY needs minimum_duration_minutes; both in 30-minute steps, at most one day.
CREATE TABLE service_offerings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider_id UUID NOT NULL REFERENCES provider_profiles (account_id) ON DELETE CASCADE,
    category_id UUID NOT NULL REFERENCES categories (id),
    title VARCHAR(120) NOT NULL,
    description TEXT,
    pricing_type VARCHAR(8) NOT NULL,
    price NUMERIC(12, 2) NOT NULL,
    currency CHAR(3) NOT NULL DEFAULT 'INR',
    duration_minutes INTEGER,
    minimum_duration_minutes INTEGER,
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- Target of the (offering_id, provider_id) FK from bookings.
    CONSTRAINT service_offerings_id_provider_key UNIQUE (id, provider_id),
    CONSTRAINT service_offerings_pricing_type_check CHECK (pricing_type IN ('FIXED', 'HOURLY')),
    CONSTRAINT service_offerings_price_check CHECK (price > 0),
    CONSTRAINT service_offerings_currency_check CHECK (currency ~ '^[A-Z]{3}$'),
    CONSTRAINT service_offerings_duration_check CHECK (
        (pricing_type = 'FIXED' AND duration_minutes IS NOT NULL AND minimum_duration_minutes IS NULL)
        OR (pricing_type = 'HOURLY' AND minimum_duration_minutes IS NOT NULL AND duration_minutes IS NULL)
    ),
    CONSTRAINT service_offerings_duration_step_check CHECK (
        duration_minutes IS NULL
        OR (duration_minutes BETWEEN 30 AND 1440 AND duration_minutes % 30 = 0)
    ),
    CONSTRAINT service_offerings_minimum_duration_step_check CHECK (
        minimum_duration_minutes IS NULL
        OR (minimum_duration_minutes BETWEEN 30 AND 1440 AND minimum_duration_minutes % 30 = 0)
    )
);

CREATE UNIQUE INDEX service_offerings_provider_title_key
    ON service_offerings (provider_id, lower(title));
CREATE INDEX service_offerings_category_active_idx ON service_offerings (category_id, provider_id)
    WHERE active;

-- One or more ranges per weekday (ISO: 1 = Monday ... 7 = Sunday), on 30-minute boundaries.
-- Non-overlap within a day is enforced by the application: an exclusion constraint on
-- (provider_id, day, time range) would need the btree_gist extension.
CREATE TABLE working_hours (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider_id UUID NOT NULL REFERENCES provider_profiles (account_id) ON DELETE CASCADE,
    day_of_week INTEGER NOT NULL,
    start_time TIME NOT NULL,
    end_time TIME NOT NULL,
    CONSTRAINT working_hours_day_check CHECK (day_of_week BETWEEN 1 AND 7),
    CONSTRAINT working_hours_range_check CHECK (end_time > start_time),
    CONSTRAINT working_hours_boundary_check CHECK (
        date_part('minute', start_time) IN (0, 30) AND date_part('second', start_time) = 0
        AND date_part('minute', end_time) IN (0, 30) AND date_part('second', end_time) = 0
    ),
    CONSTRAINT working_hours_start_key UNIQUE (provider_id, day_of_week, start_time)
);

-- ---------------------------------------------------------------------------------------------
-- Bookings
-- ---------------------------------------------------------------------------------------------

-- The offering, price and address are snapshotted so later edits never rewrite history; the
-- offering_id FK is kept for linking only. Double-booking is prevented by the booking service
-- (it locks the provider row and re-checks overlap); a DB exclusion constraint would need
-- btree_gist. Transition rules live in the booking service; the CHECKs below only keep each
-- status consistent with its timestamps and actors.
CREATE TABLE bookings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id UUID NOT NULL REFERENCES customer_profiles (account_id),
    provider_id UUID NOT NULL REFERENCES provider_profiles (account_id),
    offering_id UUID NOT NULL,
    status VARCHAR(16) NOT NULL DEFAULT 'REQUESTED',
    scheduled_start TIMESTAMPTZ NOT NULL,
    scheduled_end TIMESTAMPTZ NOT NULL,
    -- Offering snapshot.
    offering_title VARCHAR(120) NOT NULL,
    category_slug VARCHAR(64) NOT NULL,
    category_name VARCHAR(80) NOT NULL,
    pricing_type VARCHAR(8) NOT NULL,
    unit_price NUMERIC(12, 2) NOT NULL,
    duration_minutes INTEGER NOT NULL,
    agreed_price NUMERIC(12, 2) NOT NULL,
    currency CHAR(3) NOT NULL,
    -- Service address snapshot.
    service_address_line1 VARCHAR(200) NOT NULL,
    service_address_line2 VARCHAR(200),
    service_city VARCHAR(80) NOT NULL,
    service_postal_code VARCHAR(16) NOT NULL,
    customer_note TEXT,
    decline_note TEXT,
    cancellation_reason TEXT,
    cancelled_by VARCHAR(16),
    confirmed_at TIMESTAMPTZ,
    declined_at TIMESTAMPTZ,
    cancelled_at TIMESTAMPTZ,
    expired_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    version BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- The booked provider must own the offering.
    CONSTRAINT bookings_offering_provider_fkey FOREIGN KEY (offering_id, provider_id)
        REFERENCES service_offerings (id, provider_id),
    -- Target of the (booking_id, customer_id, provider_id) FK from reviews.
    CONSTRAINT bookings_id_parties_key UNIQUE (id, customer_id, provider_id),
    CONSTRAINT bookings_status_check CHECK (
        status IN ('REQUESTED', 'CONFIRMED', 'DECLINED', 'CANCELLED', 'EXPIRED', 'COMPLETED')
    ),
    -- Also implies scheduled_end > scheduled_start, since duration_minutes > 0.
    CONSTRAINT bookings_time_range_check CHECK (
        scheduled_end - scheduled_start = make_interval(mins => duration_minutes)
    ),
    CONSTRAINT bookings_pricing_type_check CHECK (pricing_type IN ('FIXED', 'HOURLY')),
    CONSTRAINT bookings_unit_price_check CHECK (unit_price > 0),
    CONSTRAINT bookings_agreed_price_check CHECK (agreed_price > 0),
    CONSTRAINT bookings_currency_check CHECK (currency ~ '^[A-Z]{3}$'),
    CONSTRAINT bookings_duration_check CHECK (duration_minutes > 0 AND duration_minutes % 30 = 0),
    CONSTRAINT bookings_cancelled_by_check CHECK (cancelled_by IN ('CUSTOMER', 'PROVIDER')),
    CONSTRAINT bookings_cancellation_check CHECK (
        (status = 'CANCELLED') = (cancelled_at IS NOT NULL AND cancelled_by IS NOT NULL)
        AND (cancelled_by IS NULL) = (cancelled_at IS NULL)
    ),
    CONSTRAINT bookings_provider_cancellation_reason_check CHECK (
        cancelled_by IS DISTINCT FROM 'PROVIDER' OR coalesce(btrim(cancellation_reason), '') <> ''
    ),
    CONSTRAINT bookings_status_timestamps_check CHECK (
        (status <> 'CONFIRMED' OR confirmed_at IS NOT NULL)
        AND (status <> 'COMPLETED' OR (confirmed_at IS NOT NULL AND completed_at IS NOT NULL))
        AND (status <> 'DECLINED' OR declined_at IS NOT NULL)
        AND (status <> 'EXPIRED' OR expired_at IS NOT NULL)
    )
);

CREATE INDEX bookings_provider_schedule_idx ON bookings (provider_id, scheduled_start);
CREATE INDEX bookings_customer_schedule_idx ON bookings (customer_id, scheduled_start);
CREATE INDEX bookings_offering_idx ON bookings (offering_id);
-- Expiry job: REQUESTED bookings whose start has passed.
CREATE INDEX bookings_requested_start_idx ON bookings (scheduled_start) WHERE status = 'REQUESTED';

-- ---------------------------------------------------------------------------------------------
-- Reviews
-- ---------------------------------------------------------------------------------------------

-- "Only for COMPLETED bookings" is enforced by the review service.
CREATE TABLE reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    booking_id UUID NOT NULL,
    customer_id UUID NOT NULL,
    provider_id UUID NOT NULL,
    rating INTEGER NOT NULL,
    comment TEXT,
    hidden_at TIMESTAMPTZ,
    hidden_by UUID REFERENCES accounts (id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT reviews_booking_key UNIQUE (booking_id),
    -- The review's customer and provider must be the booking's.
    CONSTRAINT reviews_booking_parties_fkey FOREIGN KEY (booking_id, customer_id, provider_id)
        REFERENCES bookings (id, customer_id, provider_id),
    -- Target of the (review_id, provider_id) FK from review_replies.
    CONSTRAINT reviews_id_provider_key UNIQUE (id, provider_id),
    CONSTRAINT reviews_rating_check CHECK (rating BETWEEN 1 AND 5),
    CONSTRAINT reviews_comment_check CHECK (comment IS NULL OR btrim(comment) <> ''),
    CONSTRAINT reviews_hidden_check CHECK (hidden_by IS NULL OR hidden_at IS NOT NULL)
);

CREATE INDEX reviews_provider_visible_idx ON reviews (provider_id, created_at DESC)
    WHERE hidden_at IS NULL;

-- One reply per review (the PK), written by the review's provider (the composite FK).
CREATE TABLE review_replies (
    review_id UUID PRIMARY KEY,
    provider_id UUID NOT NULL,
    body TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT review_replies_body_check CHECK (btrim(body) <> ''),
    CONSTRAINT review_replies_review_provider_fkey FOREIGN KEY (review_id, provider_id)
        REFERENCES reviews (id, provider_id) ON DELETE CASCADE
);

-- ---------------------------------------------------------------------------------------------
-- Notifications
-- ---------------------------------------------------------------------------------------------

-- type is an application-defined code such as BOOKING_REQUESTED or REVIEW_POSTED.
CREATE TABLE notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    recipient_id UUID NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
    type VARCHAR(64) NOT NULL,
    booking_id UUID REFERENCES bookings (id) ON DELETE CASCADE,
    title VARCHAR(200) NOT NULL,
    body TEXT,
    read_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT notifications_type_check CHECK (type ~ '^[A-Z][A-Z0-9_]*$')
);

CREATE INDEX notifications_recipient_idx ON notifications (recipient_id, created_at DESC);
CREATE INDEX notifications_unread_idx ON notifications (recipient_id) WHERE read_at IS NULL;
CREATE INDEX notifications_booking_idx ON notifications (booking_id) WHERE booking_id IS NOT NULL;
