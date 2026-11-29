-- B1 proposal ONLY. Root reviews/executes in the protected isolated DB; worker never runs SQL.
-- Requires A's campaign_review + immutable decision schema. No alteration of draft or permission owners.
BEGIN;
CREATE TABLE ai_itrade_campaign_publication (
  id text PRIMARY KEY,
  project_id text NOT NULL,
  enterprise_id text NOT NULL,
  workspace_id text NOT NULL REFERENCES client_workspace(id) ON DELETE RESTRICT,
  campaign_id text NOT NULL,
  campaign_revision integer NOT NULL CHECK (campaign_revision BETWEEN 1 AND 1000),
  review_id text NOT NULL UNIQUE,
  source_record_id text NOT NULL,
  generation_id text NOT NULL,
  source_task_revision integer NOT NULL CHECK (source_task_revision>0),
  result_revision integer NOT NULL CHECK (result_revision BETWEEN 1 AND 1000),
  template_hash text NOT NULL CHECK (template_hash ~ '^[a-f0-9]{64}$'),
  template jsonb NOT NULL CHECK (
    jsonb_typeof(template)='object' AND template ?& ARRAY['heading','body','ctaText']
    AND template - ARRAY['heading','body','ctaText']='{}'::jsonb
    AND jsonb_typeof(template->'heading')='string' AND length(btrim(template->>'heading')) BETWEEN 1 AND 160
    AND jsonb_typeof(template->'body')='string' AND length(btrim(template->>'body')) BETWEEN 1 AND 20000
    AND jsonb_typeof(template->'ctaText')='string' AND length(btrim(template->>'ctaText')) BETWEEN 1 AND 80),
  synthetic boolean NOT NULL,
  published_by_member_id text NOT NULL REFERENCES member_user(id) ON DELETE RESTRICT,
  public_slug text NOT NULL UNIQUE CHECK (public_slug ~ '^[A-Za-z0-9_-]{32}$'),
  status text NOT NULL CHECK (status IN ('published','withdrawn')),
  revision integer NOT NULL CHECK (revision IN (1,2)),
  idempotency_key text NOT NULL CHECK (idempotency_key ~ '^[a-f0-9]{64}$'),
  request_hash text NOT NULL CHECK (request_hash ~ '^[a-f0-9]{64}$'),
  published_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  withdrawn_at timestamptz,
  withdrawn_by_member_id text REFERENCES member_user(id) ON DELETE RESTRICT,
  withdraw_idempotency_key text CHECK (withdraw_idempotency_key ~ '^[a-f0-9]{64}$'),
  withdraw_request_hash text CHECK (withdraw_request_hash ~ '^[a-f0-9]{64}$'),
  CHECK ((status='published' AND revision=1 AND withdrawn_at IS NULL AND withdrawn_by_member_id IS NULL
    AND withdraw_idempotency_key IS NULL AND withdraw_request_hash IS NULL)
    OR (status='withdrawn' AND revision=2 AND withdrawn_at IS NOT NULL AND withdrawn_by_member_id IS NOT NULL
      AND withdraw_idempotency_key IS NOT NULL AND withdraw_request_hash IS NOT NULL AND withdrawn_at>=published_at)),
  UNIQUE (project_id,enterprise_id,id),
  UNIQUE (project_id,enterprise_id,published_by_member_id,idempotency_key),
  UNIQUE (project_id,enterprise_id,withdrawn_by_member_id,withdraw_idempotency_key),
  FOREIGN KEY (project_id,enterprise_id,review_id) REFERENCES ai_itrade_campaign_review(project_id,enterprise_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (campaign_id,campaign_revision) REFERENCES ai_itrade_campaign_version(campaign_id,revision) ON DELETE RESTRICT,
  FOREIGN KEY (project_id,enterprise_id,source_record_id) REFERENCES ai_itrade_scoped_record(project_id,enterprise_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (source_record_id,source_task_revision) REFERENCES ai_itrade_marketing_task_version(record_id,revision) ON DELETE RESTRICT,
  FOREIGN KEY (generation_id,result_revision) REFERENCES ai_itrade_marketing_result_version(generation_id,revision) ON DELETE RESTRICT
);
CREATE INDEX ai_itrade_campaign_publication_list_idx ON ai_itrade_campaign_publication(project_id,enterprise_id,published_at DESC,id DESC);

CREATE FUNCTION ai_itrade_campaign_publication_binding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' THEN
    IF OLD.status<>'published' OR OLD.revision<>1 OR NEW.status<>'withdrawn' OR NEW.revision<>2
      OR (to_jsonb(NEW)-ARRAY['status','revision','withdrawn_at','withdrawn_by_member_id','withdraw_idempotency_key','withdraw_request_hash'])
        IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','revision','withdrawn_at','withdrawn_by_member_id','withdraw_idempotency_key','withdraw_request_hash']) THEN
      RAISE EXCEPTION 'publication binding immutable or already withdrawn' USING ERRCODE='55000';
    END IF;
    RETURN NEW;
  END IF;
  -- Lock mutable source heads in the same transaction; no stale approval can mint a public slug.
  PERFORM 1 FROM ai_itrade_enterprise e JOIN ai_itrade_scoped_record r ON r.enterprise_id=e.id AND r.project_id=e.project_id
    JOIN ai_itrade_campaign c ON c.source_record_id=r.id AND c.project_id=r.project_id AND c.enterprise_id=r.enterprise_id
    JOIN ai_itrade_marketing_task t ON t.record_id=r.id
    JOIN ai_itrade_marketing_generation g ON g.id=c.generation_id AND g.record_id=r.id
    WHERE c.id=NEW.campaign_id FOR SHARE OF e,r,c,t,g;
  IF NEW.status<>'published' OR NEW.revision<>1 OR NOT EXISTS (
    SELECT 1 FROM ai_itrade_campaign_review a JOIN ai_itrade_campaign_review_decision d ON d.review_id=a.id
      JOIN ai_itrade_campaign c ON c.id=a.campaign_id AND c.project_id=a.project_id AND c.enterprise_id=a.enterprise_id
      JOIN ai_itrade_campaign_version v ON v.campaign_id=c.id AND v.revision=c.revision
      JOIN ai_itrade_scoped_record r ON r.id=c.source_record_id AND r.project_id=c.project_id AND r.enterprise_id=c.enterprise_id
      JOIN ai_itrade_enterprise e ON e.id=c.enterprise_id AND e.project_id=c.project_id
      JOIN ai_itrade_marketing_task t ON t.record_id=r.id
      JOIN ai_itrade_marketing_generation g ON g.id=c.generation_id AND g.record_id=r.id AND g.project_id=c.project_id
        AND g.enterprise_id=c.enterprise_id AND g.workspace_id=e.workspace_id
      JOIN ai_itrade_marketing_result_version rv ON rv.generation_id=g.id AND rv.revision=c.result_revision
        AND rv.ai_run_id=g.ai_run_id AND rv.prompt_version=g.prompt_version
    WHERE a.id=NEW.review_id AND a.project_id=NEW.project_id AND a.enterprise_id=NEW.enterprise_id AND e.workspace_id=NEW.workspace_id
      AND d.project_id=a.project_id AND d.enterprise_id=a.enterprise_id AND d.decision='approved' AND d.decision_revision=1
      AND d.reviewer_member_id<>a.created_by_member_id AND d.reviewer_member_id<>a.submitted_by_member_id
      AND c.status='draft' AND c.id=NEW.campaign_id AND c.revision=NEW.campaign_revision AND a.campaign_revision=c.revision
      AND c.source_record_id=NEW.source_record_id AND a.source_record_id=c.source_record_id
      AND c.generation_id=NEW.generation_id AND a.generation_id=c.generation_id
      AND c.source_task_revision=NEW.source_task_revision AND a.source_task_revision=c.source_task_revision AND t.revision=c.source_task_revision
      AND c.result_revision=NEW.result_revision AND a.result_revision=c.result_revision AND g.result_revision=c.result_revision
      AND g.status='succeeded' AND g.source_revision=c.source_task_revision AND rv.text=c.source_text
      AND r.kind='marketing-task' AND r.status='active' AND e.status='active'
      AND a.created_by_member_id=c.created_by_member_id AND a.synthetic=NEW.synthetic AND c.synthetic=NEW.synthetic AND e.synthetic=NEW.synthetic
      AND a.template_hash=NEW.template_hash AND a.template=NEW.template AND v.template=NEW.template) THEN
    RAISE EXCEPTION 'invalid approved publication binding' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ai_itrade_campaign_publication_binding BEFORE INSERT OR UPDATE ON ai_itrade_campaign_publication
  FOR EACH ROW EXECUTE FUNCTION ai_itrade_campaign_publication_binding();
CREATE FUNCTION ai_itrade_campaign_publication_retain() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'retain publication and retired slug' USING ERRCODE='55000'; END $$;
CREATE TRIGGER ai_itrade_campaign_publication_retain BEFORE DELETE OR TRUNCATE ON ai_itrade_campaign_publication
  FOR EACH STATEMENT EXECUTE FUNCTION ai_itrade_campaign_publication_retain();
COMMIT;
