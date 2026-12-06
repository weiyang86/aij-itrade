-- B44: extend ORIGINAL saved question owner with strictly paired decision types.
-- Preserve all historical rows, immutability, Run/Trace identity and output revalidation.
BEGIN;
ALTER TABLE ai_itrade_business_question DROP CONSTRAINT ai_itrade_business_question_question_id_check;
ALTER TABLE ai_itrade_business_question ADD CONSTRAINT ai_itrade_business_question_question_id_check CHECK (question_id IN ('q1','q2','q3','q4','q5','d7','d30','d90'));
ALTER TABLE ai_itrade_business_question DROP CONSTRAINT ai_itrade_business_question_prompt_version_check;
ALTER TABLE ai_itrade_business_question ADD CONSTRAINT ai_itrade_business_question_kind_prompt_check CHECK ((question_id IN ('q1','q2','q3','q4','q5') AND prompt_version='itrade-business-questions/v1') OR (question_id IN ('d7','d30','d90') AND prompt_version='itrade-analysis-decision/v1'));
-- Root-reviewed defect repair: explicit refresh may accept the SAME succeeded original Run/Trace once after a validator correction.
-- No automatic model retry, no changed snapshot/binding, no existing answer mutation; prior failed audit remains.
CREATE OR REPLACE FUNCTION ai_itrade_business_question_invariants() RETURNS trigger LANGUAGE plpgsql AS $$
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
      OR ((OLD.status IN ('succeeded','empty') OR (OLD.status = 'failed' AND OLD.error_code <> 'MODEL_OUTCOME_UNCERTAIN' AND NOT (OLD.error_code = 'QUESTION_OUTPUT_INVALID' AND OLD.answer IS NULL AND NEW.status = 'succeeded' AND NEW.answer IS NOT NULL AND NEW.error_code IS NULL AND NEW.ai_run_id = OLD.ai_run_id AND NEW.trace_id IS NOT DISTINCT FROM OLD.trace_id)))
        AND ROW(NEW.status,NEW.answer,NEW.error_code) IS DISTINCT FROM ROW(OLD.status,OLD.answer,OLD.error_code))
    THEN RAISE EXCEPTION 'Question binding/snapshot/terminal answer is immutable'; END IF;
  END IF;
  IF NEW.ai_run_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM ai_agent_run ar WHERE ar.id = NEW.ai_run_id AND ar.project_id = NEW.project_id
      AND ar.workspace_id = NEW.workspace_id AND ar.member_id = NEW.member_id AND ar.agent_code = CASE WHEN NEW.question_id IN ('d7','d30','d90') THEN 'itrade-analysis-decision-v1' WHEN NEW.question_id IN ('q1','q2','q3','q4','q5') THEN 'itrade-business-questions-v1' ELSE NULL END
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

COMMIT;
