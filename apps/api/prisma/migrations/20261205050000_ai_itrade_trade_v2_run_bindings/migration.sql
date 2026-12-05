BEGIN;

CREATE OR REPLACE FUNCTION ai_itrade_trade_recognition_invariants() RETURNS trigger LANGUAGE plpgsql AS $$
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
      AND ar.agent_code = CASE NEW.prompt_version WHEN 'itrade-trade-recognition/v1' THEN 'itrade-trade-recognition-v1' WHEN 'itrade-trade-recognition/v2' THEN 'itrade-trade-recognition-v2' END
  ) THEN RAISE EXCEPTION 'Invalid original trade recognition Run'; END IF;
  IF NEW.trace_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM ai_execution_trace t JOIN ai_agent_run ar ON ar.job_id = t.job_id
    WHERE t.id = NEW.trace_id AND ar.id = NEW.ai_run_id AND t.project_id = NEW.project_id
  ) THEN RAISE EXCEPTION 'Invalid original trade recognition Trace'; END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION ai_itrade_trade_analysis_invariants() RETURNS trigger LANGUAGE plpgsql AS $$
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
      AND ar.workspace_id = NEW.workspace_id AND ar.member_id = NEW.requester_member_id AND ar.agent_code = CASE NEW.prompt_version WHEN 'itrade-trade-analysis/v1' THEN 'itrade-trade-analysis-v1' WHEN 'itrade-trade-analysis/v2' THEN 'itrade-trade-analysis-v2' END
  ) THEN RAISE EXCEPTION 'Invalid original analysis Run'; END IF;
  IF NEW.trace_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM ai_execution_trace t JOIN ai_agent_run ar ON ar.job_id = t.job_id
    WHERE t.id = NEW.trace_id AND ar.id = NEW.ai_run_id AND t.project_id = NEW.project_id AND t.capability_code = 'text.generate'
  ) THEN RAISE EXCEPTION 'Invalid original analysis Trace'; END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION ai_itrade_trade_analysis_review_invariants() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'Trade analysis reviews are append-only'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM ai_itrade_trade_analysis g JOIN ai_agent_run ar ON ar.id = g.ai_run_id AND ar.project_id = g.project_id
      AND ar.workspace_id = g.workspace_id AND ar.member_id = g.requester_member_id AND ar.agent_code = CASE g.prompt_version WHEN 'itrade-trade-analysis/v1' THEN 'itrade-trade-analysis-v1' WHEN 'itrade-trade-analysis/v2' THEN 'itrade-trade-analysis-v2' END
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

COMMIT;

