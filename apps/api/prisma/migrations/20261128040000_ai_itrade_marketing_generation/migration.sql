-- B7: reviewed additive business provenance and immutable result versions. No AI execution/cost owner copies.
BEGIN;
CREATE TABLE ai_itrade_marketing_generation (
  id text PRIMARY KEY,
  project_id text NOT NULL,
  enterprise_id text NOT NULL,
  workspace_id text NOT NULL REFERENCES client_workspace(id) ON DELETE RESTRICT,
  record_id text NOT NULL,
  source_revision integer NOT NULL CHECK (source_revision > 0),
  requester_member_id text NOT NULL REFERENCES member_user(id) ON DELETE RESTRICT,
  language text NOT NULL CHECK (language IN ('中文','英语','印尼语','泰语','越南语','阿拉伯语','西班牙语','葡萄牙语')),
  idempotency_key text NOT NULL CONSTRAINT ai_itrade_generation_idempotency_key UNIQUE CHECK (idempotency_key ~ '^[a-f0-9]{64}$'),
  prompt_version text NOT NULL CHECK (prompt_version = 'itrade-marketing-copy/v1'),
  ai_run_id text UNIQUE,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','succeeded','failed')),
  result_revision integer NOT NULL DEFAULT 0 CHECK (result_revision BETWEEN 0 AND 1000),
  error_code text CHECK (error_code = 'MODEL_FAILED'),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id,enterprise_id,record_id)
    REFERENCES ai_itrade_scoped_record(project_id,enterprise_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (record_id,source_revision)
    REFERENCES ai_itrade_marketing_task_version(record_id,revision) ON DELETE RESTRICT,
  FOREIGN KEY (ai_run_id,project_id,workspace_id,requester_member_id)
    REFERENCES ai_agent_run(id,project_id,workspace_id,member_id) ON DELETE RESTRICT,
  CONSTRAINT ai_itrade_generation_run_prompt_key UNIQUE (id,ai_run_id,prompt_version),
  CHECK ((status='succeeded' AND result_revision>0 AND ai_run_id IS NOT NULL AND error_code IS NULL)
    OR (status='queued' AND result_revision=0 AND error_code IS NULL)
    OR (status='running' AND result_revision=0 AND ai_run_id IS NOT NULL AND error_code IS NULL)
    OR (status='failed' AND result_revision=0 AND ai_run_id IS NOT NULL AND error_code IS NOT NULL AND error_code='MODEL_FAILED'))
);
CREATE INDEX ai_itrade_marketing_generation_history_idx
  ON ai_itrade_marketing_generation(project_id,enterprise_id,record_id,created_at DESC,id DESC);

CREATE TABLE ai_itrade_marketing_result_version (
  generation_id text NOT NULL,
  revision integer NOT NULL CHECK (revision BETWEEN 1 AND 1000),
  text text NOT NULL CHECK (length(btrim(text)) BETWEEN 1 AND 20000),
  origin text NOT NULL CHECK ((origin='generated' AND revision=1) OR (origin='edited' AND revision>1)),
  actor_member_id text NOT NULL REFERENCES member_user(id) ON DELETE RESTRICT,
  ai_run_id text NOT NULL,
  prompt_version text NOT NULL CHECK (prompt_version = 'itrade-marketing-copy/v1'),
  created_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (generation_id,revision),
  FOREIGN KEY (generation_id,ai_run_id,prompt_version)
    REFERENCES ai_itrade_marketing_generation(id,ai_run_id,prompt_version) ON DELETE RESTRICT
);

CREATE FUNCTION ai_itrade_marketing_result_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'immutable marketing result version' USING ERRCODE='55000'; END $$;
CREATE TRIGGER ai_itrade_marketing_result_immutable
  BEFORE UPDATE OR DELETE OR TRUNCATE ON ai_itrade_marketing_result_version
  FOR EACH STATEMENT EXECUTE FUNCTION ai_itrade_marketing_result_immutable();

CREATE FUNCTION ai_itrade_marketing_generation_identity() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(NEW.id,NEW.project_id,NEW.enterprise_id,NEW.workspace_id,NEW.record_id,NEW.source_revision,
         NEW.requester_member_id,NEW.language,NEW.idempotency_key,NEW.prompt_version,NEW.created_at)
     IS DISTINCT FROM ROW(OLD.id,OLD.project_id,OLD.enterprise_id,OLD.workspace_id,OLD.record_id,OLD.source_revision,
         OLD.requester_member_id,OLD.language,OLD.idempotency_key,OLD.prompt_version,OLD.created_at)
    OR (OLD.ai_run_id IS NOT NULL AND NEW.ai_run_id IS DISTINCT FROM OLD.ai_run_id)
    OR (OLD.status IN ('succeeded','failed') AND NEW.status<>OLD.status)
    OR (OLD.status='running' AND NEW.status='queued')
    OR NEW.result_revision<OLD.result_revision OR NEW.result_revision>OLD.result_revision+1 THEN
    RAISE EXCEPTION 'immutable marketing generation binding' USING ERRCODE='55000';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ai_itrade_marketing_generation_identity BEFORE UPDATE ON ai_itrade_marketing_generation
  FOR EACH ROW EXECUTE FUNCTION ai_itrade_marketing_generation_identity();

CREATE FUNCTION ai_itrade_marketing_generation_no_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'retain marketing generation idempotency and origin' USING ERRCODE='55000'; END $$;
CREATE TRIGGER ai_itrade_marketing_generation_no_delete BEFORE DELETE OR TRUNCATE ON ai_itrade_marketing_generation
  FOR EACH STATEMENT EXECUTE FUNCTION ai_itrade_marketing_generation_no_delete();

-- Deferred head check supports both settle(update head then insert) and review(insert then update head).
CREATE FUNCTION ai_itrade_marketing_result_head() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE gid text; g ai_itrade_marketing_generation%ROWTYPE; n integer; hi integer;
BEGIN
  IF TG_TABLE_NAME='ai_itrade_marketing_generation' THEN gid:=NEW.id; ELSE gid:=NEW.generation_id; END IF;
  SELECT * INTO STRICT g FROM ai_itrade_marketing_generation WHERE id=gid;
  SELECT count(*)::integer,COALESCE(max(revision),0) INTO n,hi FROM ai_itrade_marketing_result_version WHERE generation_id=gid;
  IF n<>g.result_revision OR hi<>g.result_revision
    OR EXISTS(SELECT 1 FROM ai_itrade_marketing_result_version v WHERE v.generation_id=gid
      AND (v.actor_member_id<>g.requester_member_id OR v.ai_run_id<>g.ai_run_id OR v.prompt_version<>g.prompt_version)) THEN
    RAISE EXCEPTION 'marketing result head mismatch' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER ai_itrade_marketing_generation_head AFTER INSERT OR UPDATE ON ai_itrade_marketing_generation
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ai_itrade_marketing_result_head();
CREATE CONSTRAINT TRIGGER ai_itrade_marketing_result_head AFTER INSERT ON ai_itrade_marketing_result_version
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ai_itrade_marketing_result_head();
COMMIT;
