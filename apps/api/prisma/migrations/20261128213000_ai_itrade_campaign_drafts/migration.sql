-- Root reviewed: draft-only saved marketing-result references; no review or public publish permission.
BEGIN;
CREATE TABLE ai_itrade_campaign (
  id text PRIMARY KEY CHECK (id ~ '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$'),
  project_id text NOT NULL,
  enterprise_id text NOT NULL,
  source_record_id text NOT NULL,
  generation_id text NOT NULL,
  result_revision integer NOT NULL CHECK (result_revision BETWEEN 1 AND 1000),
  source_task_revision integer NOT NULL CHECK (source_task_revision > 0),
  source_text text NOT NULL CHECK (length(btrim(source_text)) BETWEEN 1 AND 20000),
  created_by_member_id text NOT NULL REFERENCES member_user(id) ON DELETE RESTRICT,
  synthetic boolean NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status = 'draft'),
  revision integer NOT NULL CHECK (revision BETWEEN 1 AND 1000),
  idempotency_key text NOT NULL CHECK (idempotency_key ~ '^[a-f0-9]{64}$'),
  request_hash text NOT NULL CHECK (request_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (project_id,enterprise_id,created_by_member_id,idempotency_key),
  FOREIGN KEY (project_id,enterprise_id,source_record_id)
    REFERENCES ai_itrade_scoped_record(project_id,enterprise_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (generation_id,result_revision)
    REFERENCES ai_itrade_marketing_result_version(generation_id,revision) ON DELETE RESTRICT,
  FOREIGN KEY (source_record_id,source_task_revision)
    REFERENCES ai_itrade_marketing_task_version(record_id,revision) ON DELETE RESTRICT
);
CREATE INDEX ai_itrade_campaign_list_idx ON ai_itrade_campaign
  (project_id,enterprise_id,created_at DESC,id DESC);
CREATE INDEX ai_itrade_campaign_parent_idx ON ai_itrade_campaign
  (project_id,enterprise_id,source_record_id);

CREATE TABLE ai_itrade_campaign_version (
  campaign_id text NOT NULL REFERENCES ai_itrade_campaign(id) ON DELETE RESTRICT,
  revision integer NOT NULL CHECK (revision BETWEEN 1 AND 1000),
  template jsonb NOT NULL CHECK (
    jsonb_typeof(template)='object' AND template ?& ARRAY['heading','body','ctaText']
    AND template - ARRAY['heading','body','ctaText'] = '{}'::jsonb
    AND jsonb_typeof(template->'heading')='string' AND length(btrim(template->>'heading')) BETWEEN 1 AND 160
    AND jsonb_typeof(template->'body')='string' AND length(btrim(template->>'body')) BETWEEN 1 AND 20000
    AND jsonb_typeof(template->'ctaText')='string' AND length(btrim(template->>'ctaText')) BETWEEN 1 AND 80),
  actor_member_id text NOT NULL REFERENCES member_user(id) ON DELETE RESTRICT,
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (campaign_id,revision)
);

CREATE FUNCTION ai_itrade_campaign_immutable_version() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'immutable campaign version' USING ERRCODE='55000'; END $$;
CREATE TRIGGER ai_itrade_campaign_immutable_version BEFORE UPDATE OR DELETE OR TRUNCATE ON ai_itrade_campaign_version
  FOR EACH STATEMENT EXECUTE FUNCTION ai_itrade_campaign_immutable_version();

CREATE FUNCTION ai_itrade_campaign_binding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NEW.revision<>1 OR NOT EXISTS (
      SELECT 1 FROM ai_itrade_marketing_generation g
      JOIN ai_itrade_marketing_result_version v ON v.generation_id=g.id AND v.revision=NEW.result_revision
        AND v.ai_run_id=g.ai_run_id AND v.prompt_version=g.prompt_version
      JOIN ai_itrade_enterprise e ON e.id=g.enterprise_id AND e.project_id=g.project_id AND e.workspace_id=g.workspace_id
      JOIN ai_itrade_scoped_record r ON r.id=g.record_id AND r.project_id=g.project_id AND r.enterprise_id=g.enterprise_id
      WHERE g.id=NEW.generation_id AND g.record_id=NEW.source_record_id AND g.project_id=NEW.project_id
        AND g.enterprise_id=NEW.enterprise_id AND g.source_revision=NEW.source_task_revision
        AND g.status='succeeded' AND g.result_revision>=v.revision AND v.text=NEW.source_text
        AND e.synthetic=NEW.synthetic AND r.kind='marketing-task' AND r.status='active') THEN
      RAISE EXCEPTION 'invalid saved campaign source' USING ERRCODE='23514';
    END IF;
  ELSIF (to_jsonb(NEW)-ARRAY['revision','updated_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['revision','updated_at'])
    OR NEW.revision<>OLD.revision+1 THEN
    RAISE EXCEPTION 'immutable campaign binding' USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ai_itrade_campaign_binding BEFORE INSERT OR UPDATE ON ai_itrade_campaign
  FOR EACH ROW EXECUTE FUNCTION ai_itrade_campaign_binding();

CREATE FUNCTION ai_itrade_campaign_retain() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'retain campaign origin and idempotency' USING ERRCODE='55000'; END $$;
CREATE TRIGGER ai_itrade_campaign_retain BEFORE DELETE OR TRUNCATE ON ai_itrade_campaign
  FOR EACH STATEMENT EXECUTE FUNCTION ai_itrade_campaign_retain();

CREATE FUNCTION ai_itrade_campaign_head() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE cid text; head integer; n integer; hi integer;
BEGIN
  IF TG_TABLE_NAME='ai_itrade_campaign' THEN cid:=NEW.id; ELSE cid:=NEW.campaign_id; END IF;
  SELECT revision INTO STRICT head FROM ai_itrade_campaign WHERE id=cid;
  SELECT count(*)::integer,COALESCE(max(revision),0) INTO n,hi FROM ai_itrade_campaign_version WHERE campaign_id=cid;
  IF n<>head OR hi<>head THEN RAISE EXCEPTION 'campaign head mismatch' USING ERRCODE='23514'; END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER ai_itrade_campaign_head AFTER INSERT OR UPDATE ON ai_itrade_campaign
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ai_itrade_campaign_head();
CREATE CONSTRAINT TRIGGER ai_itrade_campaign_version_head AFTER INSERT ON ai_itrade_campaign_version
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ai_itrade_campaign_head();

COMMIT;
