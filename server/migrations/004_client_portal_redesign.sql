-- Client portal report and explicit test-start metadata. Safe to run repeatedly; additive only.
ALTER TABLE projects ADD COLUMN IF NOT EXISTS test_started_at TIMESTAMPTZ;
ALTER TABLE projects ADD COLUMN IF NOT EXISTS test_restart_reason TEXT;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'projects_test_status_check') THEN
    ALTER TABLE projects DROP CONSTRAINT projects_test_status_check;
  END IF;
  ALTER TABLE projects ADD CONSTRAINT projects_test_status_check CHECK (test_status IN ('onboarding','recruiting','ready_to_start','testing','at_risk','report_ready','complete'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS project_report_items (
  id BIGSERIAL PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  label TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','in_progress','pass','info')),
  value TEXT,
  visible_to_client BOOLEAN NOT NULL DEFAULT TRUE,
  sort INTEGER NOT NULL DEFAULT 0,
  UNIQUE(project_id, key)
);
CREATE INDEX IF NOT EXISTS project_report_items_project_idx ON project_report_items(project_id, sort);

INSERT INTO project_report_items(project_id, key, label, status, sort)
SELECT p.id, v.key, v.label, 'pending', v.sort
FROM projects p
CROSS JOIN (VALUES
  ('tester_participation','Tester Participation',1),
  ('basic_completion_report','Basic Completion Report',2),
  ('ux_friction_review','UX Friction Review',3),
  ('bug_discovery','Bug Discovery',4),
  ('device_compatibility','Device Compatibility',5),
  ('regression_testing','Regression Testing',6),
  ('launch_readiness','Launch Readiness',7)
) AS v(key, label, sort)
WHERE (p.tier = 'starter' AND v.key IN ('tester_participation','basic_completion_report'))
   OR (p.tier = 'intelligence' AND v.key IN ('tester_participation','basic_completion_report','ux_friction_review','bug_discovery'))
   OR p.tier = 'assurance'
ON CONFLICT(project_id, key) DO NOTHING;
