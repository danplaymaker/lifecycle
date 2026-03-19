-- Lifecycle Seminar Orchestration - Database Schema
-- Run against Supabase Postgres

-- Enable UUID generation
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

---------------------------------------------------
-- SEMINARS
---------------------------------------------------
CREATE TABLE seminars (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  webflow_id    TEXT UNIQUE,
  zoom_id       TEXT UNIQUE,
  title         TEXT NOT NULL,
  start_time    TIMESTAMPTZ NOT NULL,
  end_time      TIMESTAMPTZ NOT NULL,
  status        TEXT NOT NULL DEFAULT 'draft'
                CHECK (status IN ('draft', 'scheduled', 'live', 'completed', 'cancelled')),
  activecampaign_tag_prefix TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_seminars_webflow_id ON seminars (webflow_id);
CREATE INDEX idx_seminars_zoom_id ON seminars (zoom_id);
CREATE INDEX idx_seminars_status ON seminars (status);

---------------------------------------------------
-- CONTACTS
---------------------------------------------------
CREATE TABLE contacts (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email             TEXT NOT NULL UNIQUE,
  first_name        TEXT,
  last_name         TEXT,
  company           TEXT,
  postcode          TEXT,
  phone             TEXT,
  memberstack_id    TEXT UNIQUE,
  maximiser_id      TEXT UNIQUE,
  activecampaign_id TEXT UNIQUE,
  lifecycle_member  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_contacts_email ON contacts (email);
CREATE INDEX idx_contacts_memberstack_id ON contacts (memberstack_id);
CREATE INDEX idx_contacts_maximiser_id ON contacts (maximiser_id);

---------------------------------------------------
-- SEMINAR REGISTRATIONS
---------------------------------------------------
CREATE TABLE seminar_registrations (
  id                    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  seminar_id            UUID NOT NULL REFERENCES seminars (id),
  contact_id            UUID NOT NULL REFERENCES contacts (id),
  zoom_registrant_id    TEXT,
  status                TEXT NOT NULL DEFAULT 'registered'
                        CHECK (status IN ('registered', 'attended', 'no_show', 'cancelled')),
  provisioning_status   TEXT NOT NULL DEFAULT 'pending'
                        CHECK (provisioning_status IN ('pending', 'not_required', 'provisioned', 'failed')),
  registered_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  attended_at           TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (seminar_id, contact_id)
);

CREATE INDEX idx_registrations_seminar ON seminar_registrations (seminar_id);
CREATE INDEX idx_registrations_contact ON seminar_registrations (contact_id);
CREATE INDEX idx_registrations_status ON seminar_registrations (status);

---------------------------------------------------
-- SYSTEM MAPPINGS
---------------------------------------------------
CREATE TABLE system_mappings (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  internal_id     UUID NOT NULL,
  external_system TEXT NOT NULL
                  CHECK (external_system IN ('webflow', 'zoom', 'memberstack', 'maximiser', 'activecampaign')),
  external_id     TEXT NOT NULL,
  entity_type     TEXT NOT NULL
                  CHECK (entity_type IN ('seminar', 'contact', 'registration')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (external_system, external_id, entity_type)
);

CREATE INDEX idx_mappings_internal ON system_mappings (internal_id);
CREATE INDEX idx_mappings_external ON system_mappings (external_system, external_id);

---------------------------------------------------
-- JOB RUNS
---------------------------------------------------
CREATE TABLE job_runs (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  job_type    TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending'
              CHECK (status IN ('pending', 'running', 'completed', 'failed')),
  payload     JSONB,
  result      JSONB,
  error       TEXT,
  started_at  TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_job_runs_type ON job_runs (job_type);
CREATE INDEX idx_job_runs_status ON job_runs (status);

---------------------------------------------------
-- AUDIT EVENTS
---------------------------------------------------
CREATE TABLE audit_events (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  event_type  TEXT NOT NULL,
  entity_type TEXT,
  entity_id   UUID,
  actor       TEXT DEFAULT 'system',
  payload     JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_audit_entity ON audit_events (entity_type, entity_id);
CREATE INDEX idx_audit_type ON audit_events (event_type);
CREATE INDEX idx_audit_created ON audit_events (created_at);

---------------------------------------------------
-- SYNC FAILURES
---------------------------------------------------
CREATE TABLE sync_failures (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  job_run_id  UUID REFERENCES job_runs (id),
  job_type    TEXT NOT NULL,
  entity_id   UUID,
  error       TEXT NOT NULL,
  context     JSONB,
  resolved    BOOLEAN NOT NULL DEFAULT FALSE,
  resolved_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_sync_failures_resolved ON sync_failures (resolved);
CREATE INDEX idx_sync_failures_job_type ON sync_failures (job_type);

---------------------------------------------------
-- Updated-at triggers
---------------------------------------------------
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_seminars_updated
  BEFORE UPDATE ON seminars
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_contacts_updated
  BEFORE UPDATE ON contacts
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_registrations_updated
  BEFORE UPDATE ON seminar_registrations
  FOR EACH ROW EXECUTE FUNCTION update_updated_at();
