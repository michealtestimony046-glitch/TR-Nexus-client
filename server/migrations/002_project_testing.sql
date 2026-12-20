-- Standard Google Play / TestFlight project testing foundation. Additive and safe to rerun.
ALTER TABLE projects ADD COLUMN IF NOT EXISTS platform TEXT NOT NULL DEFAULT 'android';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS tier TEXT NOT NULL DEFAULT 'starter';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS app_name TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS package_id TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS bundle_id TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS test_track TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS test_start_date DATE;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS test_timezone TEXT NOT NULL DEFAULT 'UTC';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS test_length_days INTEGER NOT NULL DEFAULT 14;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS test_status TEXT NOT NULL DEFAULT 'onboarding';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS target_testers INTEGER NOT NULL DEFAULT 12;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS report_url TEXT;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS payment_flag TEXT NOT NULL DEFAULT 'none';
ALTER TABLE projects ADD COLUMN IF NOT EXISTS is_test BOOLEAN NOT NULL DEFAULT FALSE;

UPDATE projects SET platform = 'android' WHERE platform IS NULL OR platform NOT IN ('android', 'ios');
UPDATE projects SET tier = CASE WHEN LOWER(COALESCE(service,'')) LIKE '%assurance%' THEN 'assurance' WHEN LOWER(COALESCE(service,'')) LIKE '%intelligence%' THEN 'intelligence' ELSE 'starter' END;
UPDATE projects SET test_status = 'onboarding' WHERE test_status IS NULL OR test_status NOT IN ('onboarding', 'recruiting', 'testing', 'at_risk', 'report_ready', 'complete');
UPDATE projects SET test_timezone = 'UTC' WHERE test_timezone IS NULL OR test_timezone = '';
UPDATE projects SET test_length_days = 14 WHERE test_length_days IS NULL OR test_length_days < 1;
UPDATE projects SET target_testers = CASE tier WHEN 'intelligence' THEN 20 WHEN 'assurance' THEN 30 ELSE 12 END;
UPDATE projects SET payment_flag = 'none' WHERE payment_flag IS NULL OR payment_flag NOT IN ('none', 'refunded', 'disputed');

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='projects_test_platform_check') THEN ALTER TABLE projects ADD CONSTRAINT projects_test_platform_check CHECK (platform IN ('android','ios')); END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='projects_test_tier_check') THEN ALTER TABLE projects ADD CONSTRAINT projects_test_tier_check CHECK (tier IN ('starter','intelligence','assurance')); END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='projects_test_status_check') THEN ALTER TABLE projects ADD CONSTRAINT projects_test_status_check CHECK (test_status IN ('onboarding','recruiting','testing','at_risk','report_ready','complete')); END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='projects_payment_flag_check') THEN ALTER TABLE projects ADD CONSTRAINT projects_payment_flag_check CHECK (payment_flag IN ('none','refunded','disputed')); END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='projects_test_length_check') THEN ALTER TABLE projects ADD CONSTRAINT projects_test_length_check CHECK (test_length_days BETWEEN 1 AND 365); END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='projects_target_testers_check') THEN ALTER TABLE projects ADD CONSTRAINT projects_target_testers_check CHECK (target_testers BETWEEN 1 AND 500); END IF;
END $$;

CREATE TABLE IF NOT EXISTS project_testers (
  id BIGSERIAL PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  handle TEXT NOT NULL CHECK (char_length(handle) BETWEEN 1 AND 80),
  discord_handle TEXT CHECK (discord_handle IS NULL OR char_length(discord_handle) <= 80),
  status TEXT NOT NULL DEFAULT 'opted_in' CHECK (status IN ('opted_in', 'dropped', 'replaced')),
  added_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  dropped_at TIMESTAMPTZ,
  replaced_by_id BIGINT REFERENCES project_testers(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS project_testers_project_idx ON project_testers(project_id, status);

CREATE TABLE IF NOT EXISTS project_daily_counts (
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  opted_in_count INTEGER NOT NULL CHECK (opted_in_count BETWEEN 0 AND 500),
  note TEXT CHECK (note IS NULL OR char_length(note) <= 1000),
  recorded_by TEXT NOT NULL,
  PRIMARY KEY (project_id, date)
);

CREATE TABLE IF NOT EXISTS project_events (
  id BIGSERIAL PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (char_length(type) BETWEEN 1 AND 80),
  actor TEXT NOT NULL,
  summary TEXT NOT NULL CHECK (char_length(summary) BETWEEN 1 AND 2000),
  visible_to_client BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS project_events_project_idx ON project_events(project_id, created_at DESC);
