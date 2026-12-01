-- Indexed questions retain ORIGINAL question.application_context metadata only.
-- Canonical copy, results, sources, Run/Trace/cost remain original owners.
CREATE TABLE ai_itrade_marketing_generation_plan_binding (
  generation_id text PRIMARY KEY REFERENCES ai_itrade_marketing_generation(id) ON DELETE RESTRICT,
  plan_id text NOT NULL,
  plan_revision integer NOT NULL CHECK (plan_revision BETWEEN 1 AND 1000),
  request_identity text NOT NULL UNIQUE CHECK (request_identity ~ '^[a-f0-9]{64}$'),
  request_digest text NOT NULL CHECK (request_digest ~ '^[a-f0-9]{64}$'),
  plan_version_digest text NOT NULL CHECK (plan_version_digest ~ '^[a-f0-9]{64}$'),
  input_mode text NOT NULL CHECK (input_mode='saved-plan-goal-json/v1'),
  bound_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (plan_id,plan_revision) REFERENCES ai_itrade_marketing_plan_version(plan_id,revision) ON DELETE RESTRICT
);
CREATE FUNCTION ai_itrade_check_generation_plan_binding() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE g ai_itrade_marketing_generation%ROWTYPE; p ai_itrade_marketing_plan%ROWTYPE; v ai_itrade_marketing_plan_version%ROWTYPE;
BEGIN
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'Immutable plan generation binding'; END IF;
  SELECT * INTO g FROM ai_itrade_marketing_generation WHERE id=NEW.generation_id FOR SHARE;
  SELECT * INTO p FROM ai_itrade_marketing_plan WHERE id=NEW.plan_id FOR SHARE;
  SELECT * INTO v FROM ai_itrade_marketing_plan_version WHERE plan_id=NEW.plan_id AND revision=NEW.plan_revision;
  IF g.id IS NULL OR p.id IS NULL OR v.plan_id IS NULL OR
    g.project_id<>p.project_id OR g.enterprise_id<>p.enterprise_id OR g.workspace_id<>p.workspace_id OR
    g.record_id<>p.record_id OR g.source_revision<>p.source_revision OR p.status<>'succeeded' OR
    g.status<>'queued' OR g.ai_run_id IS NOT NULL OR g.result_revision<>0 OR
    NEW.request_identity<>g.idempotency_key OR
    NEW.plan_version_digest<>encode(sha256(convert_to(v.content::text,'UTF8')),'hex') THEN
    RAISE EXCEPTION 'Plan generation binding mismatch';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ai_itrade_generation_plan_binding_guard BEFORE INSERT OR UPDATE OR DELETE
  ON ai_itrade_marketing_generation_plan_binding FOR EACH ROW EXECUTE FUNCTION ai_itrade_check_generation_plan_binding();
