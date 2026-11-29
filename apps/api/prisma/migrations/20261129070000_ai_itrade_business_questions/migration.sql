-- B10 root reviewed additive migration: original self-owned ScopedRecord, snapshot binding and original Run/Trace FKs.
-- One original ScopedRecord parent and one question child; no identities, grants, assignments, metrics or AI ledger copies.
CREATE TABLE ai_itrade_business_question (
  record_id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES project_profile(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  enterprise_id TEXT NOT NULL REFERENCES ai_itrade_enterprise(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  workspace_id TEXT NOT NULL REFERENCES client_workspace(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  member_id TEXT NOT NULL REFERENCES member_user(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  question_id TEXT NOT NULL CHECK (question_id IN ('q1','q2','q3','q4','q5')),
  idempotency_key TEXT NOT NULL UNIQUE CHECK (idempotency_key ~ '^[a-f0-9]{64}$'),
  prompt_version TEXT NOT NULL CHECK (prompt_version = 'itrade-business-questions/v1'),
  snapshot JSONB NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
  -- Business delivery cache only, with empty/parse failure; original Run/Trace/usage remain AI owner truth.
  status TEXT NOT NULL CHECK (status IN ('queued','running','succeeded','failed','empty')),
  ai_run_id TEXT NULL,
  trace_id TEXT NULL REFERENCES ai_execution_trace(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  answer JSONB NULL CHECK (answer IS NULL OR jsonb_typeof(answer) = 'object'),
  error_code TEXT NULL CHECK (error_code IN ('MODEL_FAILED','MODEL_OUTCOME_UNCERTAIN','QUESTION_OUTPUT_INVALID')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id, enterprise_id, record_id)
    REFERENCES ai_itrade_scoped_record(project_id, enterprise_id, id) ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY (ai_run_id, project_id, workspace_id, member_id)
    REFERENCES ai_agent_run(id, project_id, workspace_id, member_id) ON DELETE RESTRICT ON UPDATE CASCADE,
  CHECK (trace_id IS NULL OR ai_run_id IS NOT NULL),
  CHECK ((status IN ('queued','running') AND answer IS NULL AND error_code IS NULL)
    OR (status = 'empty' AND ai_run_id IS NULL AND trace_id IS NULL AND answer IS NULL AND error_code IS NULL)
    OR (status = 'succeeded' AND ai_run_id IS NOT NULL AND answer IS NOT NULL AND error_code IS NULL)
    OR (status = 'failed' AND ai_run_id IS NOT NULL AND answer IS NULL AND error_code IS NOT NULL))
);
CREATE INDEX ai_itrade_business_question_history_idx
  ON ai_itrade_business_question(project_id, enterprise_id, workspace_id, member_id, created_at DESC, record_id DESC);
CREATE UNIQUE INDEX ai_itrade_business_question_run_uq ON ai_itrade_business_question(ai_run_id) WHERE ai_run_id IS NOT NULL;

CREATE FUNCTION ai_itrade_business_question_invariants() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP IN ('DELETE','TRUNCATE') THEN RAISE EXCEPTION 'Business question history is immutable'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM ai_itrade_scoped_record r JOIN ai_itrade_enterprise e
      ON e.id = r.enterprise_id AND e.project_id = r.project_id
    WHERE r.id = NEW.record_id AND r.project_id = NEW.project_id AND r.enterprise_id = NEW.enterprise_id
      AND r.kind = 'business-question' AND r.status = 'active' AND r.owner_member_id = NEW.member_id
      AND e.workspace_id = NEW.workspace_id AND e.status = 'active' AND r.synthetic = e.synthetic
  ) THEN RAISE EXCEPTION 'Question requires original self-owned active scoped parent'; END IF;
  IF TG_OP = 'UPDATE' THEN
    IF ROW(NEW.record_id,NEW.project_id,NEW.enterprise_id,NEW.workspace_id,NEW.member_id,NEW.question_id,
        NEW.idempotency_key,NEW.prompt_version,NEW.snapshot,NEW.created_at)
      IS DISTINCT FROM ROW(OLD.record_id,OLD.project_id,OLD.enterprise_id,OLD.workspace_id,OLD.member_id,OLD.question_id,
        OLD.idempotency_key,OLD.prompt_version,OLD.snapshot,OLD.created_at)
      OR (OLD.ai_run_id IS NOT NULL AND NEW.ai_run_id IS DISTINCT FROM OLD.ai_run_id)
      OR (OLD.trace_id IS NOT NULL AND NEW.trace_id IS DISTINCT FROM OLD.trace_id)
      OR (OLD.answer IS NOT NULL AND NEW.answer IS DISTINCT FROM OLD.answer)
      OR (OLD.status = 'running' AND NEW.status = 'queued')
      OR ((OLD.status IN ('succeeded','empty') OR (OLD.status = 'failed' AND OLD.error_code <> 'MODEL_OUTCOME_UNCERTAIN'))
        AND ROW(NEW.status,NEW.answer,NEW.error_code) IS DISTINCT FROM ROW(OLD.status,OLD.answer,OLD.error_code))
    THEN RAISE EXCEPTION 'Question binding/snapshot/terminal answer is immutable'; END IF;
  END IF;
  IF NEW.ai_run_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM ai_agent_run ar WHERE ar.id = NEW.ai_run_id AND ar.project_id = NEW.project_id
      AND ar.workspace_id = NEW.workspace_id AND ar.member_id = NEW.member_id AND ar.agent_code = 'itrade-business-questions-v1'
  ) THEN RAISE EXCEPTION 'Invalid original question Run'; END IF;
  IF (NEW.status = 'succeeded' OR NEW.error_code = 'QUESTION_OUTPUT_INVALID') AND NOT EXISTS (
    SELECT 1 FROM ai_agent_run ar WHERE ar.id = NEW.ai_run_id AND ar.status = 'succeeded'
  ) THEN RAISE EXCEPTION 'Question output requires original succeeded Run'; END IF;
  IF NEW.trace_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM ai_execution_trace t JOIN ai_agent_run ar ON ar.job_id = t.job_id
    WHERE t.id = NEW.trace_id AND ar.id = NEW.ai_run_id AND t.project_id = NEW.project_id AND t.capability_code = 'text.generate'
  ) THEN RAISE EXCEPTION 'Invalid original question Trace'; END IF;
  IF NEW.trace_id IS NOT NULL AND (NEW.status = 'succeeded' OR NEW.error_code = 'QUESTION_OUTPUT_INVALID') AND NOT EXISTS (
    SELECT 1 FROM ai_execution_trace t WHERE t.id = NEW.trace_id AND t.status = 'succeeded'
  ) THEN RAISE EXCEPTION 'Question output requires original succeeded Trace'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ai_itrade_business_question_row_invariants BEFORE INSERT OR UPDATE OR DELETE
  ON ai_itrade_business_question FOR EACH ROW EXECUTE FUNCTION ai_itrade_business_question_invariants();
CREATE TRIGGER ai_itrade_business_question_no_truncate BEFORE TRUNCATE
  ON ai_itrade_business_question FOR EACH STATEMENT EXECUTE FUNCTION ai_itrade_business_question_invariants();
