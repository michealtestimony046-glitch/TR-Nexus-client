-- Additive onboarding metadata and persistent defaults/settings.
CREATE TABLE IF NOT EXISTS project_checklist_items (
  id BIGSERIAL PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  key TEXT NOT NULL,
  label TEXT NOT NULL CHECK (char_length(label) BETWEEN 1 AND 500),
  required BOOLEAN NOT NULL DEFAULT TRUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','done')),
  value TEXT,
  completed_at TIMESTAMPTZ,
  completed_by TEXT,
  UNIQUE(project_id,key)
);
CREATE INDEX IF NOT EXISTS project_checklist_project_idx ON project_checklist_items(project_id);
CREATE TABLE IF NOT EXISTS project_links (
  id BIGSERIAL PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  label TEXT NOT NULL CHECK (char_length(label) BETWEEN 1 AND 200),
  url TEXT NOT NULL CHECK (char_length(url) <= 2048),
  kind TEXT NOT NULL DEFAULT 'other' CHECK (kind IN ('play_store','testing_link','google_group','testflight','report','other')),
  visible_to_client BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS project_links_project_idx ON project_links(project_id);
CREATE TABLE IF NOT EXISTS project_files (
  id BIGSERIAL PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  uploader_role TEXT NOT NULL CHECK (uploader_role IN ('client','admin')),
  uploader_id TEXT NOT NULL,
  filename TEXT NOT NULL,
  mime TEXT NOT NULL,
  size BIGINT NOT NULL CHECK (size BETWEEN 1 AND 10485760),
  kind TEXT NOT NULL DEFAULT 'other' CHECK (kind IN ('report','screenshot','client_upload','other')),
  visible_to_client BOOLEAN NOT NULL DEFAULT TRUE,
  storage_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS project_files_project_idx ON project_files(project_id);
CREATE TABLE IF NOT EXISTS project_onboarding_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id=1),
  settings JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO project_onboarding_settings(id,settings) VALUES (1, '{"maxFileSizeBytes":10485760,"allowedFiles":{"png":"image/png","jpg":"image/jpeg","webp":"image/webp","pdf":"application/pdf","csv":"text/csv","docx":"application/vnd.openxmlformats-officedocument.wordprocessingml.document","txt":"text/plain"},"testLengthDays":14,"updateMessages":[],"checklistTemplates":{"android":[{"key":"store_or_testing_link","label":"App Play Store or testing link","required":true},{"key":"package_name","label":"Package name","required":true},{"key":"google_group","label":"Add our testers Google Group to the closed-testing track","required":true,"instructions":"Add the supplied testers Google Group to your closed-testing track."},{"key":"track_active","label":"Confirm the closed testing track is active","required":true},{"key":"project_contact","label":"Project contact","required":true}],"ios":[{"key":"testflight_link","label":"TestFlight invite link","required":true},{"key":"bundle_id","label":"Bundle ID","required":true},{"key":"build_number","label":"Build number","required":true},{"key":"testing_instructions","label":"Testing instructions","required":true}]}}'::jsonb) ON CONFLICT(id) DO NOTHING;
