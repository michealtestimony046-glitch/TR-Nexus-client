-- Setter Program foundation. Safe to run repeatedly; all objects are additive.
CREATE TABLE IF NOT EXISTS setter_settings (key TEXT PRIMARY KEY, value JSONB NOT NULL, updated_by TEXT, updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS setter_audit_log (id BIGSERIAL PRIMARY KEY, actor_email TEXT NOT NULL, action TEXT NOT NULL, entity TEXT NOT NULL, entity_id TEXT, details JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS setter_applications (id BIGSERIAL PRIMARY KEY, user_id TEXT NOT NULL, email TEXT NOT NULL, answers JSONB NOT NULL DEFAULT '{}'::jsonb, status TEXT NOT NULL DEFAULT 'applied', reviewed_by TEXT, reviewed_at TIMESTAMPTZ, decline_reason TEXT, admin_message TEXT, is_test BOOLEAN NOT NULL DEFAULT FALSE, applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS setters (id BIGSERIAL PRIMARY KEY, user_id TEXT NOT NULL, setter_code TEXT NOT NULL UNIQUE, full_name TEXT NOT NULL, discord_username TEXT NOT NULL, discord_id TEXT, x_handle TEXT, time_zone TEXT, status TEXT NOT NULL DEFAULT 'Approved', wallet_network TEXT, wallet_address TEXT, applied_at TIMESTAMPTZ, approved_at TIMESTAMPTZ, notes TEXT, is_test BOOLEAN NOT NULL DEFAULT FALSE, invite_url TEXT, invite_expires_at TIMESTAMPTZ, private_channel_id TEXT, private_channel_url TEXT, onboarding_error_code TEXT, discord_username_mismatch BOOLEAN NOT NULL DEFAULT FALSE, join_acknowledged_at TIMESTAMPTZ);
ALTER TABLE setters ADD COLUMN IF NOT EXISTS invite_url TEXT;
ALTER TABLE setters ADD COLUMN IF NOT EXISTS invite_expires_at TIMESTAMPTZ;
ALTER TABLE setters ADD COLUMN IF NOT EXISTS private_channel_id TEXT;
ALTER TABLE setters ADD COLUMN IF NOT EXISTS private_channel_url TEXT;
ALTER TABLE setters ADD COLUMN IF NOT EXISTS onboarding_error_code TEXT;
ALTER TABLE setters ADD COLUMN IF NOT EXISTS discord_username_mismatch BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE setters ADD COLUMN IF NOT EXISTS join_acknowledged_at TIMESTAMPTZ;
CREATE TABLE IF NOT EXISTS setter_onboarding_locks (setter_id BIGINT NOT NULL REFERENCES setters(id) ON DELETE CASCADE, action TEXT NOT NULL, lock_token TEXT NOT NULL, acquired_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (setter_id, action));

CREATE TABLE IF NOT EXISTS setter_leads (id BIGSERIAL PRIMARY KEY, setter_id BIGINT REFERENCES setters(id) ON DELETE SET NULL, lead_username TEXT, platform TEXT, post_link TEXT, status TEXT NOT NULL DEFAULT 'pending', checklist JSONB NOT NULL DEFAULT '{}'::jsonb, duplicate_of BIGINT, project_id TEXT, rejection_reason TEXT, staff_notes TEXT, logged_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, is_test BOOLEAN NOT NULL DEFAULT FALSE);
CREATE TABLE IF NOT EXISTS setter_checkins (id BIGSERIAL PRIMARY KEY, setter_id BIGINT REFERENCES setters(id) ON DELETE CASCADE, date DATE NOT NULL, replies INTEGER NOT NULL DEFAULT 0, links_sent INTEGER NOT NULL DEFAULT 0, is_test BOOLEAN NOT NULL DEFAULT FALSE);
CREATE TABLE IF NOT EXISTS setter_earnings_ledger (id BIGSERIAL PRIMARY KEY, setter_id BIGINT REFERENCES setters(id) ON DELETE CASCADE, type TEXT NOT NULL CHECK (type IN ('earned','paid','adjustment')), amount NUMERIC(12,2) NOT NULL, lead_id BIGINT, tx_id TEXT, note TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP, is_test BOOLEAN NOT NULL DEFAULT FALSE);
CREATE TABLE IF NOT EXISTS setter_payouts (id BIGSERIAL PRIMARY KEY, setter_id BIGINT REFERENCES setters(id) ON DELETE CASCADE, amount NUMERIC(12,2) NOT NULL, tx_id TEXT, paid_at TIMESTAMPTZ, is_test BOOLEAN NOT NULL DEFAULT FALSE);
CREATE TABLE IF NOT EXISTS setter_training_lessons (id BIGSERIAL PRIMARY KEY, title TEXT NOT NULL, body TEXT NOT NULL, "order" INTEGER NOT NULL DEFAULT 0, required BOOLEAN NOT NULL DEFAULT FALSE);
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'client';
CREATE INDEX IF NOT EXISTS setter_applications_status_idx ON setter_applications(status);
CREATE INDEX IF NOT EXISTS setters_user_id_idx ON setters(user_id);
