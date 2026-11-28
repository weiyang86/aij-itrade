-- B8 coordinator-reviewed additive recognition provenance, no execution or cost owner.
BEGIN;
-- Proposal ONLY. Root reviews/applies this through its formal schema/migration owner.
-- No status/queue/usage columns: execution truth remains ai_agent_run / ai_execution_trace.
CREATE TABLE ai_itrade_trade_recognition (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES project_profile(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  enterprise_id TEXT NOT NULL REFERENCES ai_itrade_enterprise(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES client_workspace(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  record_id TEXT NOT NULL,
  source_revision INTEGER NOT NULL CHECK (source_revision BETWEEN 1 AND 2147483646),
  requester_member_id TEXT NOT NULL REFERENCES member_user(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  idempotency_key TEXT NOT NULL UNIQUE CHECK (idempotency_key ~ '^[a-f0-9]{64}$'),
  prompt_version TEXT NOT NULL CHECK (prompt_version = 'itrade-trade-recognition/v1'),
  ai_run_id TEXT NULL,
  -- Exact successful-attempt reference only, no copied Trace status/cost ledger.
  trace_id TEXT NULL REFERENCES ai_execution_trace(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  suggestion JSONB NULL CHECK (suggestion IS NULL OR jsonb_typeof(suggestion) = 'object'),
  parse_error_code TEXT NULL CHECK (parse_error_code = 'RECOGNITION_OUTPUT_INVALID'),
  review JSONB NULL CHECK (review IS NULL OR jsonb_typeof(review) = 'object'),
  reviewed_revision INTEGER NULL,
  reviewer_member_id TEXT NULL REFERENCES member_user(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id, enterprise_id, record_id) REFERENCES ai_itrade_scoped_record(project_id, enterprise_id, id) ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY (record_id, source_revision) REFERENCES ai_itrade_trade_document_version(record_id, revision) ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY (record_id, reviewed_revision) REFERENCES ai_itrade_trade_document_version(record_id, revision) ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY (ai_run_id, project_id, workspace_id, requester_member_id) REFERENCES ai_agent_run(id, project_id, workspace_id, member_id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (suggestion IS NULL OR (ai_run_id IS NOT NULL AND parse_error_code IS NULL)),
  CHECK (parse_error_code IS NULL OR (ai_run_id IS NOT NULL AND suggestion IS NULL)),
  CHECK ((review IS NULL AND reviewed_revision IS NULL AND reviewer_member_id IS NULL)
    OR (review IS NOT NULL AND reviewed_revision IS NOT NULL AND reviewed_revision = source_revision + 1 AND reviewer_member_id IS NOT NULL AND suggestion IS NOT NULL))
);
CREATE INDEX ai_itrade_trade_recognition_history_idx ON ai_itrade_trade_recognition(record_id, created_at DESC, id DESC);
CREATE UNIQUE INDEX ai_itrade_trade_recognition_reviewed_version_uq ON ai_itrade_trade_recognition(record_id, reviewed_revision) WHERE reviewed_revision IS NOT NULL;
CREATE FUNCTION ai_itrade_trade_recognition_invariants() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP IN ('DELETE', 'TRUNCATE') THEN RAISE EXCEPTION 'Trade recognition history is immutable'; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF ROW(NEW.id, NEW.project_id, NEW.enterprise_id, NEW.workspace_id, NEW.record_id, NEW.source_revision,
        NEW.requester_member_id, NEW.idempotency_key, NEW.prompt_version, NEW.created_at)
      IS DISTINCT FROM ROW(OLD.id, OLD.project_id, OLD.enterprise_id, OLD.workspace_id, OLD.record_id, OLD.source_revision,
        OLD.requester_member_id, OLD.idempotency_key, OLD.prompt_version, OLD.created_at)
      OR (OLD.ai_run_id IS NOT NULL AND NEW.ai_run_id IS DISTINCT FROM OLD.ai_run_id)
      OR (OLD.trace_id IS NOT NULL AND NEW.trace_id IS DISTINCT FROM OLD.trace_id)
      OR (OLD.suggestion IS NOT NULL AND NEW.suggestion IS DISTINCT FROM OLD.suggestion)
      OR (OLD.parse_error_code IS NOT NULL AND NEW.parse_error_code IS DISTINCT FROM OLD.parse_error_code)
      OR (OLD.reviewed_revision IS NOT NULL AND ROW(NEW.review, NEW.reviewed_revision, NEW.reviewer_member_id)
        IS DISTINCT FROM ROW(OLD.review, OLD.reviewed_revision, OLD.reviewer_member_id))
    THEN RAISE EXCEPTION 'Trade recognition binding/output/review is immutable'; END IF;
  END IF;
  IF NEW.ai_run_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM ai_agent_run ar WHERE ar.id = NEW.ai_run_id AND ar.project_id = NEW.project_id
      AND ar.workspace_id = NEW.workspace_id AND ar.member_id = NEW.requester_member_id
      AND ar.agent_code = 'itrade-trade-recognition-v1'
  ) THEN RAISE EXCEPTION 'Invalid original trade recognition Run'; END IF;
  IF NEW.trace_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM ai_execution_trace t JOIN ai_agent_run ar ON ar.job_id = t.job_id
    WHERE t.id = NEW.trace_id AND ar.id = NEW.ai_run_id AND t.project_id = NEW.project_id
  ) THEN RAISE EXCEPTION 'Invalid original trade recognition Trace'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ai_itrade_trade_recognition_row_invariants BEFORE INSERT OR UPDATE OR DELETE
  ON ai_itrade_trade_recognition FOR EACH ROW EXECUTE FUNCTION ai_itrade_trade_recognition_invariants();
CREATE TRIGGER ai_itrade_trade_recognition_no_truncate BEFORE TRUNCATE
  ON ai_itrade_trade_recognition FOR EACH STATEMENT EXECUTE FUNCTION ai_itrade_trade_recognition_invariants();

COMMIT;
