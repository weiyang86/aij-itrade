-- B9 root reviewed: original Run/Trace, immutable source and append-only human versions.
BEGIN;
-- PROPOSAL ONLY: root owns public Prisma schema/migrations and all execution.
-- No execution/queue/status/cost ledger: ai_agent_run/ai_execution_trace stay original truth.
CREATE TABLE ai_itrade_trade_analysis (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES project_profile(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  enterprise_id TEXT NOT NULL REFERENCES ai_itrade_enterprise(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES client_workspace(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  record_id TEXT NOT NULL,
  source_revision INTEGER NOT NULL CHECK (source_revision BETWEEN 1 AND 2147483646),
  requester_member_id TEXT NOT NULL REFERENCES member_user(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  idempotency_key TEXT NOT NULL UNIQUE CHECK (idempotency_key ~ '^[a-f0-9]{64}$'),
  prompt_version TEXT NOT NULL CHECK (prompt_version = 'itrade-trade-analysis/v1'),
  ai_run_id TEXT NULL,
  trace_id TEXT NULL REFERENCES ai_execution_trace(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  suggestion JSONB NULL CHECK (suggestion IS NULL OR jsonb_typeof(suggestion) = 'object'),
  parse_error_code TEXT NULL CHECK (parse_error_code = 'ANALYSIS_OUTPUT_INVALID'),
  review_revision INTEGER NOT NULL DEFAULT 0 CHECK (review_revision BETWEEN 0 AND 2147483646),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id, enterprise_id, record_id) REFERENCES ai_itrade_scoped_record(project_id, enterprise_id, id) ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY (record_id, source_revision) REFERENCES ai_itrade_trade_document_version(record_id, revision) ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY (ai_run_id, project_id, workspace_id, requester_member_id) REFERENCES ai_agent_run(id, project_id, workspace_id, member_id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (suggestion IS NULL OR (ai_run_id IS NOT NULL AND parse_error_code IS NULL)),
  CHECK (parse_error_code IS NULL OR (ai_run_id IS NOT NULL AND suggestion IS NULL)),
  CHECK (review_revision = 0 OR (ai_run_id IS NOT NULL AND trace_id IS NOT NULL AND suggestion IS NOT NULL AND parse_error_code IS NULL))
);
CREATE INDEX ai_itrade_trade_analysis_history_idx ON ai_itrade_trade_analysis(record_id, created_at DESC, id DESC);
CREATE UNIQUE INDEX ai_itrade_trade_analysis_run_uq ON ai_itrade_trade_analysis(ai_run_id) WHERE ai_run_id IS NOT NULL;

CREATE TABLE ai_itrade_trade_analysis_review (
  analysis_id TEXT NOT NULL REFERENCES ai_itrade_trade_analysis(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  revision INTEGER NOT NULL CHECK (revision BETWEEN 1 AND 2147483646),
  content JSONB NOT NULL CHECK (jsonb_typeof(content) = 'object'),
  confirmed_by TEXT NOT NULL REFERENCES member_user(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  confirmed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (analysis_id, revision)
);

CREATE FUNCTION ai_itrade_trade_analysis_invariants() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP IN ('DELETE', 'TRUNCATE') THEN RAISE EXCEPTION 'Trade analysis history is immutable'; END IF;
  IF TG_OP = 'INSERT' AND NEW.review_revision <> 0 THEN RAISE EXCEPTION 'Trade analysis must start without review'; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF ROW(NEW.id, NEW.project_id, NEW.enterprise_id, NEW.workspace_id, NEW.record_id, NEW.source_revision,
        NEW.requester_member_id, NEW.idempotency_key, NEW.prompt_version, NEW.created_at)
      IS DISTINCT FROM ROW(OLD.id, OLD.project_id, OLD.enterprise_id, OLD.workspace_id, OLD.record_id, OLD.source_revision,
        OLD.requester_member_id, OLD.idempotency_key, OLD.prompt_version, OLD.created_at)
      OR (OLD.ai_run_id IS NOT NULL AND NEW.ai_run_id IS DISTINCT FROM OLD.ai_run_id)
      OR (OLD.trace_id IS NOT NULL AND NEW.trace_id IS DISTINCT FROM OLD.trace_id)
      OR (OLD.suggestion IS NOT NULL AND NEW.suggestion IS DISTINCT FROM OLD.suggestion)
      OR (OLD.parse_error_code IS NOT NULL AND NEW.parse_error_code IS DISTINCT FROM OLD.parse_error_code)
      OR NEW.review_revision NOT IN (OLD.review_revision, OLD.review_revision + 1)
    THEN RAISE EXCEPTION 'Trade analysis source/Run/output is immutable; reviews only append'; END IF;
  END IF;
  IF NEW.ai_run_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM ai_agent_run ar WHERE ar.id = NEW.ai_run_id AND ar.project_id = NEW.project_id
      AND ar.workspace_id = NEW.workspace_id AND ar.member_id = NEW.requester_member_id AND ar.agent_code = 'itrade-trade-analysis-v1'
  ) THEN RAISE EXCEPTION 'Invalid original analysis Run'; END IF;
  IF NEW.trace_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM ai_execution_trace t JOIN ai_agent_run ar ON ar.job_id = t.job_id
    WHERE t.id = NEW.trace_id AND ar.id = NEW.ai_run_id AND t.project_id = NEW.project_id AND t.capability_code = 'text.generate'
  ) THEN RAISE EXCEPTION 'Invalid original analysis Trace'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ai_itrade_trade_analysis_row_invariants BEFORE INSERT OR UPDATE OR DELETE
  ON ai_itrade_trade_analysis FOR EACH ROW EXECUTE FUNCTION ai_itrade_trade_analysis_invariants();
CREATE TRIGGER ai_itrade_trade_analysis_no_truncate BEFORE TRUNCATE
  ON ai_itrade_trade_analysis FOR EACH STATEMENT EXECUTE FUNCTION ai_itrade_trade_analysis_invariants();

CREATE FUNCTION ai_itrade_trade_analysis_review_invariants() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'Trade analysis reviews are append-only'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM ai_itrade_trade_analysis g JOIN ai_agent_run ar ON ar.id = g.ai_run_id AND ar.project_id = g.project_id
      AND ar.workspace_id = g.workspace_id AND ar.member_id = g.requester_member_id AND ar.agent_code = 'itrade-trade-analysis-v1'
    JOIN ai_execution_trace t ON t.id = g.trace_id AND t.job_id = ar.job_id AND t.project_id = g.project_id
      AND t.capability_code = 'text.generate' AND t.status = 'succeeded'
    WHERE g.id = NEW.analysis_id AND g.review_revision = NEW.revision AND g.suggestion IS NOT NULL
      AND g.parse_error_code IS NULL AND ar.status = 'succeeded'
  ) THEN RAISE EXCEPTION 'Review requires CAS and valid original analysis'; END IF;
  IF NEW.revision > 1 AND NOT EXISTS (SELECT 1 FROM ai_itrade_trade_analysis_review
    WHERE analysis_id = NEW.analysis_id AND revision = NEW.revision - 1)
  THEN RAISE EXCEPTION 'Review history cannot have gaps'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ai_itrade_trade_analysis_review_immutable BEFORE INSERT OR UPDATE OR DELETE
  ON ai_itrade_trade_analysis_review FOR EACH ROW EXECUTE FUNCTION ai_itrade_trade_analysis_review_invariants();
CREATE TRIGGER ai_itrade_trade_analysis_review_no_truncate BEFORE TRUNCATE
  ON ai_itrade_trade_analysis_review FOR EACH STATEMENT EXECUTE FUNCTION ai_itrade_trade_analysis_review_invariants();

-- A parent CAS must never commit without the matching review insertion (including audit rollback).
CREATE FUNCTION ai_itrade_trade_analysis_review_head() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE expected INTEGER; actual INTEGER; total BIGINT;
BEGIN
  SELECT review_revision INTO expected FROM ai_itrade_trade_analysis WHERE id = NEW.id;
  SELECT COALESCE(MAX(revision),0), COUNT(*) INTO actual,total FROM ai_itrade_trade_analysis_review WHERE analysis_id = NEW.id;
  IF expected IS DISTINCT FROM actual OR total <> expected THEN RAISE EXCEPTION 'Analysis review head/history mismatch'; END IF;
  RETURN NEW;
END;
$$;
CREATE CONSTRAINT TRIGGER ai_itrade_trade_analysis_review_head_check AFTER INSERT OR UPDATE
  ON ai_itrade_trade_analysis DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ai_itrade_trade_analysis_review_head();

COMMIT;
