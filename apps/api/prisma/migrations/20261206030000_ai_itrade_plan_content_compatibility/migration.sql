-- B43: retain the original binding owner and immutable historical identities.
-- A generation may use a different saved task revision only when the COMPLETE
-- stored business draft is equal (JSONB object-key order is immaterial; array
-- order and every value remain significant). UI step is stored separately.
-- No existing row, binding, source digest, Run or result is modified.
CREATE OR REPLACE FUNCTION ai_itrade_check_generation_plan_binding() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE g ai_itrade_marketing_generation%ROWTYPE; p ai_itrade_marketing_plan%ROWTYPE; v ai_itrade_marketing_plan_version%ROWTYPE;
  generation_draft jsonb; plan_draft jsonb;
BEGIN
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'Immutable plan generation binding'; END IF;
  SELECT * INTO g FROM ai_itrade_marketing_generation WHERE id=NEW.generation_id FOR SHARE;
  SELECT * INTO p FROM ai_itrade_marketing_plan WHERE id=NEW.plan_id FOR SHARE;
  SELECT * INTO v FROM ai_itrade_marketing_plan_version WHERE plan_id=NEW.plan_id AND revision=NEW.plan_revision;
  SELECT draft INTO generation_draft FROM ai_itrade_marketing_task_version
    WHERE record_id=g.record_id AND revision=g.source_revision FOR SHARE;
  SELECT draft INTO plan_draft FROM ai_itrade_marketing_task_version
    WHERE record_id=p.record_id AND revision=p.source_revision FOR SHARE;
  IF g.id IS NULL OR p.id IS NULL OR v.plan_id IS NULL OR
    g.project_id<>p.project_id OR g.enterprise_id<>p.enterprise_id OR g.workspace_id<>p.workspace_id OR
    g.record_id<>p.record_id OR generation_draft IS NULL OR plan_draft IS NULL OR
    generation_draft IS DISTINCT FROM plan_draft OR p.status<>'succeeded' OR
    g.status<>'queued' OR g.ai_run_id IS NOT NULL OR g.result_revision<>0 OR
    NEW.request_identity<>g.idempotency_key OR
    NEW.plan_version_digest<>encode(sha256(convert_to(v.content::text,'UTF8')),'hex') THEN
    RAISE EXCEPTION 'Plan generation binding mismatch';
  END IF;
  RETURN NEW;
END $$;
