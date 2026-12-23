-- The admin's decision on a pro is now a gate: only an approved pro is listed. It was the Verified
-- badge, so pros who held it stay approved and everyone else who finished setting up is under
-- review. A pro's state is read from these columns:
--   approved_at set      approved (there is no way back; suspending the account takes a pro off)
--   sent_back_at set     sent back with a reason, until they send the profile in again
--   neither, set up      under review
ALTER TABLE provider_profiles RENAME COLUMN verified_at TO approved_at;
ALTER TABLE provider_profiles RENAME COLUMN verified_by TO approved_by;
ALTER TABLE provider_profiles
    RENAME CONSTRAINT provider_profiles_verified_by_fkey TO provider_profiles_approved_by_fkey;
ALTER TABLE provider_profiles
    RENAME CONSTRAINT provider_profiles_verified_check TO provider_profiles_approved_by_check;

ALTER TABLE provider_profiles
    ADD COLUMN sent_back_at TIMESTAMPTZ,
    ADD COLUMN sent_back_by UUID REFERENCES accounts (id),
    ADD COLUMN sent_back_reason VARCHAR(500);

-- The application never verified a pro before they finished setting up, but nothing enforced it.
UPDATE provider_profiles SET approved_at = NULL, approved_by = NULL
    WHERE onboarding_completed_at IS NULL AND approved_at IS NOT NULL;

ALTER TABLE provider_profiles
    ADD CONSTRAINT provider_profiles_decision_after_setup_check CHECK (
        onboarding_completed_at IS NOT NULL OR (approved_at IS NULL AND sent_back_at IS NULL)
    ),
    ADD CONSTRAINT provider_profiles_one_decision_check CHECK (
        approved_at IS NULL OR sent_back_at IS NULL
    ),
    ADD CONSTRAINT provider_profiles_sent_back_check CHECK (
        (sent_back_at IS NULL) = (sent_back_reason IS NULL)
        AND (sent_back_by IS NULL OR sent_back_at IS NOT NULL)
    ),
    ADD CONSTRAINT provider_profiles_sent_back_reason_check CHECK (btrim(sent_back_reason) <> '');

DROP INDEX provider_profiles_unverified_idx;

-- Admin review queue: pros under review.
CREATE INDEX provider_profiles_review_queue_idx ON provider_profiles (created_at)
    WHERE onboarding_completed_at IS NOT NULL AND approved_at IS NULL AND sent_back_at IS NULL;
