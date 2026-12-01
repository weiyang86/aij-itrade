-- B20 root-reviewed additive migration. Original source/file/Run/Trace/grants/audit remain sole owners.
-- Persisted derived index positions and lexical terms; no source body copy.
CREATE TABLE public.ai_itrade_knowledge_index (
  id uuid PRIMARY KEY,
  project_id text NOT NULL REFERENCES public.project_profile(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  enterprise_id text NOT NULL,
  workspace_id text NOT NULL REFERENCES public.client_workspace(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  actor_member_id text NOT NULL REFERENCES public.member_user(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  source_key varchar(64) NOT NULL CHECK (source_key ~ '^[a-f0-9]{64}$'),
  request_key varchar(128) NOT NULL CHECK (request_key ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'),
  fingerprint varchar(64) NOT NULL CHECK (fingerprint ~ '^[a-f0-9]{64}$'),
  source_kind text NOT NULL CHECK (source_kind IN ('private','shared')),
  document_id text NOT NULL REFERENCES public.ai_knowledge_document(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  source_revision integer NOT NULL CHECK (source_revision>0),
  publication_id uuid REFERENCES public.ai_itrade_knowledge_share_publication(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  title text NOT NULL CHECK (char_length(title) BETWEEN 1 AND 160),
  content_digest varchar(64) NOT NULL CHECK (content_digest ~ '^[a-f0-9]{64}$'),
  index_version integer NOT NULL CHECK (index_version>0),
  chunker_version text NOT NULL CHECK (chunker_version='itrade-utf16/v1'),
  state text NOT NULL CHECK (state IN ('building','ready','failed')),
  active boolean NOT NULL DEFAULT false,
  chunk_count integer NOT NULL DEFAULT 0 CHECK (chunk_count BETWEEN 0 AND 100),
  failure_code varchar(128),
  created_at timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id,enterprise_id) REFERENCES public.ai_itrade_enterprise(project_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (document_id,source_revision) REFERENCES public.ai_knowledge_document_version(document_id,revision) ON DELETE RESTRICT ON UPDATE RESTRICT,
  UNIQUE (project_id,enterprise_id,workspace_id,actor_member_id,request_key),
  UNIQUE (project_id,enterprise_id,workspace_id,source_key,index_version),
  CHECK ((source_kind='private' AND publication_id IS NULL) OR (source_kind='shared' AND publication_id IS NOT NULL)),
  CHECK ((state='ready' AND chunk_count>0 AND failure_code IS NULL)
    OR (state='building' AND NOT active AND chunk_count=0 AND failure_code IS NULL)
    OR (state='failed' AND NOT active AND chunk_count=0 AND failure_code IS NOT NULL AND failure_code ~ '^[A-Z_]+$'))
);
CREATE UNIQUE INDEX ai_itrade_knowledge_index_active_key ON public.ai_itrade_knowledge_index
  (project_id,enterprise_id,workspace_id,source_key) WHERE active;
CREATE INDEX ai_itrade_knowledge_index_scope_idx ON public.ai_itrade_knowledge_index (project_id,enterprise_id,workspace_id,created_at DESC,id DESC);
CREATE TABLE public.ai_itrade_knowledge_index_chunk (
  index_id uuid NOT NULL REFERENCES public.ai_itrade_knowledge_index(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  id uuid NOT NULL,
  ordinal integer NOT NULL CHECK (ordinal BETWEEN 1 AND 100),
  start_offset integer NOT NULL CHECK (start_offset>=0),
  end_offset integer NOT NULL CHECK (end_offset>start_offset AND end_offset-start_offset<=800 AND end_offset<=50000),
  terms jsonb NOT NULL CHECK (jsonb_typeof(terms)='array' AND jsonb_array_length(terms)<=800),
  pages jsonb NOT NULL CHECK (jsonb_typeof(pages)='array' AND jsonb_array_length(pages)<=20),
  paragraphs jsonb NOT NULL CHECK (jsonb_typeof(paragraphs)='array' AND jsonb_array_length(paragraphs)<=50000),
  PRIMARY KEY (index_id,id), UNIQUE (index_id,ordinal), UNIQUE (index_id,start_offset)
);
-- Chunks are immutable metadata; no edit/delete API. Rebuild appends a new attempt and new derived positions.

-- Sourced marketing request and immutable business result versions.
-- Business request/result projection only; original AIJ Run/Trace/idempotency/budget remain authoritative.
CREATE TABLE ai_itrade_marketing_plan (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES project_profile(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  enterprise_id TEXT NOT NULL REFERENCES ai_itrade_enterprise(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES client_workspace(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  record_id TEXT NOT NULL,
  source_revision INTEGER NOT NULL CHECK (source_revision BETWEEN 1 AND 2147483646),
  task_digest TEXT NOT NULL CHECK (task_digest ~ '^[a-f0-9]{64}$'),
  sources JSONB NOT NULL CHECK (jsonb_typeof(sources)='array' AND jsonb_array_length(sources) BETWEEN 1 AND 3),
  requester_member_id TEXT NOT NULL REFERENCES member_user(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  request_identity TEXT NOT NULL UNIQUE CHECK (request_identity ~ '^[a-f0-9]{64}$'),
  binding_digest TEXT NOT NULL CHECK (binding_digest ~ '^[a-f0-9]{64}$'),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (idempotency_key ~ '^[a-f0-9]{64}$'),
  prompt_version TEXT NOT NULL CHECK (prompt_version='itrade-marketing-plan/v1'),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','succeeded','failed')),
  result_revision INTEGER NOT NULL DEFAULT 0 CHECK (result_revision BETWEEN 0 AND 1000),
  ai_run_id TEXT NULL,
  ai_trace_id TEXT NULL REFERENCES ai_execution_trace(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  failure TEXT NULL CHECK (failure IN ('MODEL_FAILED','MODEL_REFUSED','MODEL_OUTPUT_INVALID')),
  outcome_uncertain BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id,enterprise_id,record_id) REFERENCES ai_itrade_scoped_record(project_id,enterprise_id,id) ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY (record_id,source_revision) REFERENCES ai_itrade_marketing_task_version(record_id,revision) ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY (ai_run_id,project_id,workspace_id,requester_member_id) REFERENCES ai_agent_run(id,project_id,workspace_id,member_id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK ((status='succeeded' AND result_revision>0 AND ai_run_id IS NOT NULL AND ai_trace_id IS NOT NULL AND failure IS NULL AND NOT outcome_uncertain)
    OR (status<>'succeeded' AND result_revision=0)),
  CHECK ((status='failed' AND failure IS NOT NULL AND ai_run_id IS NOT NULL) OR (status<>'failed' AND failure IS NULL)),
  CHECK (NOT outcome_uncertain OR (status='running' AND ai_run_id IS NOT NULL))
);
CREATE INDEX ai_itrade_marketing_plan_history_idx ON ai_itrade_marketing_plan(project_id,enterprise_id,record_id,created_at DESC,id DESC);
CREATE UNIQUE INDEX ai_itrade_marketing_plan_run_uq ON ai_itrade_marketing_plan(ai_run_id) WHERE ai_run_id IS NOT NULL;

CREATE TABLE ai_itrade_marketing_plan_version (
  plan_id TEXT NOT NULL REFERENCES ai_itrade_marketing_plan(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  revision INTEGER NOT NULL CHECK (revision BETWEEN 1 AND 1000),
  content JSONB NOT NULL CHECK (jsonb_typeof(content)='object'),
  origin TEXT NOT NULL CHECK (origin IN ('generated','edited')),
  actor_member_id TEXT NOT NULL REFERENCES member_user(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  ai_run_id TEXT NOT NULL REFERENCES ai_agent_run(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  ai_trace_id TEXT NOT NULL REFERENCES ai_execution_trace(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  prompt_version TEXT NOT NULL CHECK (prompt_version='itrade-marketing-plan/v1'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(plan_id,revision),
  CHECK ((revision=1 AND origin='generated') OR (revision>1 AND origin='edited'))
);

CREATE FUNCTION ai_itrade_marketing_plan_invariants() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP IN ('DELETE','TRUNCATE') THEN RAISE EXCEPTION 'Marketing plan bindings/history are immutable'; END IF;
  IF TG_OP='INSERT' AND (NEW.result_revision<>0 OR NEW.status<>'queued' OR NEW.ai_run_id IS NOT NULL OR NEW.ai_trace_id IS NOT NULL)
    THEN RAISE EXCEPTION 'Plan starts as a durable unbound request'; END IF;
  IF TG_OP='UPDATE' THEN
    IF ROW(NEW.id,NEW.project_id,NEW.enterprise_id,NEW.workspace_id,NEW.record_id,NEW.source_revision,NEW.task_digest,NEW.sources,
        NEW.requester_member_id,NEW.request_identity,NEW.binding_digest,NEW.idempotency_key,NEW.prompt_version,NEW.created_at)
      IS DISTINCT FROM ROW(OLD.id,OLD.project_id,OLD.enterprise_id,OLD.workspace_id,OLD.record_id,OLD.source_revision,OLD.task_digest,OLD.sources,
        OLD.requester_member_id,OLD.request_identity,OLD.binding_digest,OLD.idempotency_key,OLD.prompt_version,OLD.created_at)
      OR (OLD.ai_run_id IS NOT NULL AND NEW.ai_run_id IS DISTINCT FROM OLD.ai_run_id)
      OR NEW.result_revision NOT IN (OLD.result_revision,OLD.result_revision+1)
      OR (OLD.status='running' AND NEW.status='queued')
      OR (OLD.status='failed' AND ROW(NEW.status,NEW.failure,NEW.result_revision,NEW.outcome_uncertain,NEW.ai_trace_id)
        IS DISTINCT FROM ROW(OLD.status,OLD.failure,OLD.result_revision,OLD.outcome_uncertain,OLD.ai_trace_id))
      OR (OLD.status='succeeded' AND (NEW.status<>'succeeded' OR NEW.ai_trace_id IS DISTINCT FROM OLD.ai_trace_id))
    THEN RAISE EXCEPTION 'Invalid immutable plan binding or revision transition'; END IF;
  END IF;
  IF NEW.ai_run_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ai_agent_run ar
    WHERE ar.id=NEW.ai_run_id AND ar.project_id=NEW.project_id AND ar.workspace_id=NEW.workspace_id
      AND ar.member_id=NEW.requester_member_id AND ar.agent_code='itrade-marketing-plan-v1')
    THEN RAISE EXCEPTION 'Invalid original marketing plan Run'; END IF;
  IF NEW.ai_trace_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM ai_execution_trace t JOIN ai_agent_run ar ON ar.job_id=t.job_id
    WHERE ar.id=NEW.ai_run_id AND t.id=NEW.ai_trace_id AND t.project_id=NEW.project_id AND t.capability_code='text.generate')
    THEN RAISE EXCEPTION 'Invalid original marketing plan Trace'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ai_itrade_marketing_plan_row_invariants BEFORE INSERT OR UPDATE OR DELETE
  ON ai_itrade_marketing_plan FOR EACH ROW EXECUTE FUNCTION ai_itrade_marketing_plan_invariants();
CREATE TRIGGER ai_itrade_marketing_plan_no_truncate BEFORE TRUNCATE
  ON ai_itrade_marketing_plan FOR EACH STATEMENT EXECUTE FUNCTION ai_itrade_marketing_plan_invariants();

CREATE FUNCTION ai_itrade_marketing_plan_version_invariants() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Plan versions are append-only'; END IF;
  IF NOT EXISTS (SELECT 1 FROM ai_itrade_marketing_plan p
    JOIN ai_agent_run ar ON ar.id=p.ai_run_id AND ar.project_id=p.project_id AND ar.workspace_id=p.workspace_id
      AND ar.member_id=p.requester_member_id AND ar.agent_code='itrade-marketing-plan-v1' AND ar.status='succeeded'
    JOIN ai_execution_trace t ON t.id=p.ai_trace_id AND t.job_id=ar.job_id AND t.project_id=p.project_id
      AND t.capability_code='text.generate' AND t.status='succeeded'
    WHERE p.id=NEW.plan_id AND p.result_revision=NEW.revision AND p.status='succeeded' AND p.failure IS NULL
      AND p.ai_run_id=NEW.ai_run_id AND p.ai_trace_id=NEW.ai_trace_id AND p.prompt_version=NEW.prompt_version
      AND p.requester_member_id=NEW.actor_member_id)
    THEN RAISE EXCEPTION 'Plan version requires CAS and original successful Run/Trace'; END IF;
  IF NEW.revision>1 AND NOT EXISTS (SELECT 1 FROM ai_itrade_marketing_plan_version WHERE plan_id=NEW.plan_id AND revision=NEW.revision-1)
    THEN RAISE EXCEPTION 'Plan versions cannot have gaps'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ai_itrade_marketing_plan_version_immutable BEFORE INSERT OR UPDATE OR DELETE
  ON ai_itrade_marketing_plan_version FOR EACH ROW EXECUTE FUNCTION ai_itrade_marketing_plan_version_invariants();
CREATE TRIGGER ai_itrade_marketing_plan_version_no_truncate BEFORE TRUNCATE
  ON ai_itrade_marketing_plan_version FOR EACH STATEMENT EXECUTE FUNCTION ai_itrade_marketing_plan_version_invariants();

CREATE FUNCTION ai_itrade_marketing_plan_head_check() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE expected INTEGER; actual INTEGER; total BIGINT;
BEGIN
  SELECT result_revision INTO expected FROM ai_itrade_marketing_plan WHERE id=NEW.id;
  SELECT COALESCE(MAX(revision),0),COUNT(*) INTO actual,total FROM ai_itrade_marketing_plan_version WHERE plan_id=NEW.id;
  IF expected IS DISTINCT FROM actual OR total<>expected THEN RAISE EXCEPTION 'Plan head/history mismatch'; END IF;
  RETURN NEW;
END;
$$;
CREATE CONSTRAINT TRIGGER ai_itrade_marketing_plan_head AFTER INSERT OR UPDATE
  ON ai_itrade_marketing_plan DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ai_itrade_marketing_plan_head_check();
