-- Proposal ONLY: root reviews/applies after B's publication table. Worker does not execute DB operations.
BEGIN;
CREATE TABLE ai_itrade_lead (
  id text PRIMARY KEY,
  project_id text NOT NULL,
  enterprise_id text NOT NULL,
  workspace_id text NOT NULL REFERENCES client_workspace(id) ON DELETE RESTRICT,
  publication_id text NOT NULL,
  campaign_id text NOT NULL,
  source_record_id text NOT NULL,
  normalization_version integer NOT NULL DEFAULT 1 CHECK (normalization_version=1),
  normalized_email text NOT NULL CHECK (length(normalized_email) BETWEEN 3 AND 254 AND normalized_email=lower(btrim(normalized_email) COLLATE "C")),
  contact_name text NOT NULL CHECK (length(contact_name) BETWEEN 1 AND 100),
  email text NOT NULL CHECK (length(email) BETWEEN 3 AND 254 AND normalized_email=lower(btrim(email) COLLATE "C")),
  company text NOT NULL DEFAULT '' CHECK (length(company)<=160),
  phone text NOT NULL DEFAULT '' CHECK (length(phone)<=40),
  message text NOT NULL DEFAULT '' CHECK (length(message)<=2000),
  consent boolean NOT NULL CHECK (consent=true),
  consent_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','contacted','qualified','closed')),
  note text NOT NULL DEFAULT '' CHECK (length(note)<=2000),
  revision integer NOT NULL DEFAULT 1 CHECK (revision>0),
  synthetic boolean NOT NULL,
  correlation_id text CHECK (correlation_id IS NULL OR correlation_id ~ '^[A-Za-z0-9_-]{1,128}$'),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(project_id,publication_id,normalized_email),
  UNIQUE(project_id,enterprise_id,id),
  FOREIGN KEY(project_id,enterprise_id,publication_id) REFERENCES ai_itrade_campaign_publication(project_id,enterprise_id,id) ON DELETE RESTRICT,
  FOREIGN KEY(project_id,enterprise_id,source_record_id) REFERENCES ai_itrade_scoped_record(project_id,enterprise_id,id) ON DELETE RESTRICT
);
CREATE INDEX ai_itrade_lead_list_idx ON ai_itrade_lead(project_id,enterprise_id,created_at DESC,id DESC);
CREATE TABLE ai_itrade_lead_change (
  id text PRIMARY KEY,
  project_id text NOT NULL,
  enterprise_id text NOT NULL,
  lead_id text NOT NULL,
  revision integer NOT NULL CHECK (revision>=2),
  status text NOT NULL CHECK (status IN ('new','contacted','qualified','closed')),
  note text NOT NULL CHECK (length(note)<=2000),
  actor_member_id text NOT NULL REFERENCES member_user(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(lead_id,revision),
  FOREIGN KEY(project_id,enterprise_id,lead_id) REFERENCES ai_itrade_lead(project_id,enterprise_id,id) ON DELETE RESTRICT
);
CREATE FUNCTION ai_itrade_lead_binding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' THEN
    IF NEW.revision<>OLD.revision+1 OR (to_jsonb(NEW)-ARRAY['status','note','revision','updated_at'])
      IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','note','revision','updated_at']) THEN
      RAISE EXCEPTION 'lead contact and source immutable' USING ERRCODE='55000';
    END IF;
  ELSE
    IF NEW.revision<>1 OR NEW.status<>'new' OR NEW.note<>'' OR NOT EXISTS (
      SELECT 1 FROM ai_itrade_campaign_publication p WHERE p.id=NEW.publication_id
        AND p.project_id=NEW.project_id AND p.enterprise_id=NEW.enterprise_id AND p.workspace_id=NEW.workspace_id
        AND p.campaign_id=NEW.campaign_id AND p.source_record_id=NEW.source_record_id AND p.synthetic=NEW.synthetic
        AND p.status='published' AND p.revision=1) THEN
      RAISE EXCEPTION 'invalid published lead binding' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ai_itrade_lead_binding BEFORE INSERT OR UPDATE ON ai_itrade_lead FOR EACH ROW EXECUTE FUNCTION ai_itrade_lead_binding();
CREATE FUNCTION ai_itrade_lead_retain() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'retain lead and append-only follow-up' USING ERRCODE='55000'; END $$;
CREATE TRIGGER ai_itrade_lead_retain BEFORE DELETE OR TRUNCATE ON ai_itrade_lead FOR EACH STATEMENT EXECUTE FUNCTION ai_itrade_lead_retain();
CREATE TRIGGER ai_itrade_lead_change_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON ai_itrade_lead_change FOR EACH STATEMENT EXECUTE FUNCTION ai_itrade_lead_retain();
-- Deferred head consistency: successful contact follow-up always has exactly one append-only change per CAS revision.
CREATE FUNCTION ai_itrade_lead_head() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE lid text; head integer; n integer; hi integer;
BEGIN
  IF TG_TABLE_NAME='ai_itrade_lead' THEN lid:=NEW.id; ELSE lid:=NEW.lead_id; END IF;
  SELECT revision INTO STRICT head FROM ai_itrade_lead WHERE id=lid;
  SELECT count(*)::integer,COALESCE(max(revision),1) INTO n,hi FROM ai_itrade_lead_change WHERE lead_id=lid;
  IF n<>head-1 OR hi<>head THEN RAISE EXCEPTION 'lead follow-up head mismatch' USING ERRCODE='23514'; END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER ai_itrade_lead_head AFTER INSERT OR UPDATE ON ai_itrade_lead DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ai_itrade_lead_head();
CREATE CONSTRAINT TRIGGER ai_itrade_lead_change_head AFTER INSERT ON ai_itrade_lead_change DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ai_itrade_lead_head();
COMMIT;
