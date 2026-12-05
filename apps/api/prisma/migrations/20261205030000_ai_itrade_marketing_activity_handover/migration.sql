BEGIN;

ALTER TABLE ai_itrade_campaign_publication ALTER COLUMN review_id DROP NOT NULL;
ALTER TABLE ai_itrade_campaign_publication ADD COLUMN publication_mode text NOT NULL DEFAULT 'reviewed';
ALTER TABLE ai_itrade_campaign_publication ADD CONSTRAINT ai_itrade_publication_mode_check
  CHECK ((publication_mode='reviewed' AND review_id IS NOT NULL) OR (publication_mode='direct' AND review_id IS NULL));
CREATE UNIQUE INDEX ai_itrade_publication_direct_version_key ON ai_itrade_campaign_publication(project_id,enterprise_id,campaign_id,campaign_revision)
  WHERE publication_mode='direct';

CREATE OR REPLACE FUNCTION ai_itrade_campaign_publication_binding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' THEN
    IF OLD.status<>'published' OR OLD.revision<>1 OR NEW.status<>'withdrawn' OR NEW.revision<>2
      OR (to_jsonb(NEW)-ARRAY['status','revision','withdrawn_at','withdrawn_by_member_id','withdraw_idempotency_key','withdraw_request_hash'])
        IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','revision','withdrawn_at','withdrawn_by_member_id','withdraw_idempotency_key','withdraw_request_hash']) THEN
      RAISE EXCEPTION 'publication binding immutable or already withdrawn' USING ERRCODE='55000';
    END IF;
    RETURN NEW;
  END IF;
  PERFORM 1 FROM ai_itrade_enterprise enterprise JOIN ai_itrade_scoped_record record ON record.enterprise_id=enterprise.id AND record.project_id=enterprise.project_id
    JOIN ai_itrade_campaign campaign ON campaign.source_record_id=record.id AND campaign.project_id=record.project_id AND campaign.enterprise_id=record.enterprise_id
    JOIN ai_itrade_marketing_task task ON task.record_id=record.id
    JOIN ai_itrade_marketing_generation generation ON generation.id=campaign.generation_id AND generation.record_id=record.id
    WHERE campaign.id=NEW.campaign_id FOR SHARE OF enterprise,record,campaign,task,generation;
  IF NEW.status<>'published' OR NEW.revision<>1 OR NOT EXISTS (
    SELECT 1 FROM ai_itrade_campaign campaign JOIN ai_itrade_campaign_version version ON version.campaign_id=campaign.id AND version.revision=campaign.revision
      JOIN ai_itrade_scoped_record record ON record.id=campaign.source_record_id AND record.project_id=campaign.project_id AND record.enterprise_id=campaign.enterprise_id
      JOIN ai_itrade_enterprise enterprise ON enterprise.id=campaign.enterprise_id AND enterprise.project_id=campaign.project_id
      JOIN ai_itrade_marketing_task task ON task.record_id=record.id
      JOIN ai_itrade_marketing_generation generation ON generation.id=campaign.generation_id AND generation.record_id=record.id
        AND generation.project_id=campaign.project_id AND generation.enterprise_id=campaign.enterprise_id AND generation.workspace_id=enterprise.workspace_id
      JOIN ai_itrade_marketing_result_version result ON result.generation_id=generation.id AND result.revision=campaign.result_revision
        AND result.ai_run_id=generation.ai_run_id AND result.prompt_version=generation.prompt_version
    WHERE campaign.id=NEW.campaign_id AND campaign.project_id=NEW.project_id AND campaign.enterprise_id=NEW.enterprise_id
      AND enterprise.workspace_id=NEW.workspace_id AND enterprise.status='active' AND enterprise.synthetic=NEW.synthetic AND campaign.synthetic=NEW.synthetic
      AND campaign.status='draft' AND campaign.revision=NEW.campaign_revision AND campaign.source_record_id=NEW.source_record_id
      AND campaign.generation_id=NEW.generation_id AND campaign.source_task_revision=NEW.source_task_revision AND task.revision=NEW.source_task_revision
      AND campaign.result_revision=NEW.result_revision AND generation.result_revision=NEW.result_revision AND generation.source_revision=NEW.source_task_revision
      AND generation.status='succeeded' AND result.text=campaign.source_text AND version.template=NEW.template AND record.kind='marketing-task' AND record.status='active'
      AND ((NEW.publication_mode='direct' AND NEW.review_id IS NULL) OR (NEW.publication_mode='reviewed' AND EXISTS (
        SELECT 1 FROM ai_itrade_campaign_review review JOIN ai_itrade_campaign_review_decision decision ON decision.review_id=review.id
        WHERE review.id=NEW.review_id AND review.project_id=NEW.project_id AND review.enterprise_id=NEW.enterprise_id
          AND decision.project_id=review.project_id AND decision.enterprise_id=review.enterprise_id AND decision.decision='approved' AND decision.decision_revision=1
          AND decision.reviewer_member_id<>review.created_by_member_id AND decision.reviewer_member_id<>review.submitted_by_member_id
          AND review.campaign_id=campaign.id AND review.campaign_revision=campaign.revision AND review.source_record_id=campaign.source_record_id
          AND review.generation_id=campaign.generation_id AND review.source_task_revision=campaign.source_task_revision AND review.result_revision=campaign.result_revision
          AND review.created_by_member_id=campaign.created_by_member_id AND review.synthetic=NEW.synthetic AND review.template_hash=NEW.template_hash AND review.template=NEW.template)))) THEN
    RAISE EXCEPTION 'invalid publication binding' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;

ALTER TABLE ai_itrade_lead ALTER COLUMN publication_id DROP NOT NULL;
ALTER TABLE ai_itrade_lead ALTER COLUMN consent DROP NOT NULL;
ALTER TABLE ai_itrade_lead ALTER COLUMN consent_at DROP NOT NULL;
ALTER TABLE ai_itrade_lead DROP CONSTRAINT ai_itrade_lead_consent_check;
ALTER TABLE ai_itrade_lead ADD COLUMN source text NOT NULL DEFAULT 'landing-form';
ALTER TABLE ai_itrade_lead ADD COLUMN recorded_by_member_id text REFERENCES member_user(id) ON DELETE RESTRICT;
ALTER TABLE ai_itrade_lead ADD COLUMN idempotency_key text;
ALTER TABLE ai_itrade_lead ADD COLUMN request_hash text;
ALTER TABLE ai_itrade_lead ADD CONSTRAINT ai_itrade_lead_provenance_check CHECK (
  (source='landing-form' AND publication_id IS NOT NULL AND consent IS TRUE AND consent_at IS NOT NULL
    AND recorded_by_member_id IS NULL AND idempotency_key IS NULL AND request_hash IS NULL)
  OR (source='manual' AND publication_id IS NULL AND consent IS NULL AND consent_at IS NULL AND recorded_by_member_id IS NOT NULL
    AND idempotency_key IS NOT NULL AND idempotency_key ~ '^[a-f0-9]{64}$' AND request_hash IS NOT NULL AND request_hash ~ '^[a-f0-9]{64}$'));
CREATE UNIQUE INDEX ai_itrade_manual_lead_request_key ON ai_itrade_lead(project_id,enterprise_id,recorded_by_member_id,idempotency_key) WHERE source='manual';
CREATE INDEX ai_itrade_lead_campaign_list_idx ON ai_itrade_lead(project_id,enterprise_id,campaign_id,created_at DESC,id DESC);

CREATE OR REPLACE FUNCTION ai_itrade_lead_binding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='UPDATE' THEN
    IF NEW.revision<>OLD.revision+1 OR (to_jsonb(NEW)-ARRAY['status','note','revision','updated_at'])
      IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','note','revision','updated_at']) THEN
      RAISE EXCEPTION 'lead contact and source immutable' USING ERRCODE='55000';
    END IF;
  ELSE
    IF NEW.revision<>1 OR NEW.status<>'new' OR NEW.note<>'' OR NOT EXISTS (
      SELECT 1 FROM ai_itrade_campaign campaign JOIN ai_itrade_scoped_record record ON record.id=campaign.source_record_id
        AND record.project_id=campaign.project_id AND record.enterprise_id=campaign.enterprise_id
        JOIN ai_itrade_enterprise enterprise ON enterprise.id=campaign.enterprise_id AND enterprise.project_id=campaign.project_id
      WHERE campaign.id=NEW.campaign_id AND campaign.project_id=NEW.project_id AND campaign.enterprise_id=NEW.enterprise_id
        AND campaign.source_record_id=NEW.source_record_id AND campaign.synthetic=NEW.synthetic AND campaign.status='draft'
        AND enterprise.workspace_id=NEW.workspace_id AND enterprise.status='active' AND enterprise.synthetic=NEW.synthetic
        AND record.kind='marketing-task' AND record.status='active'
        AND ((NEW.source='manual' AND NEW.publication_id IS NULL) OR (NEW.source='landing-form' AND EXISTS (
          SELECT 1 FROM ai_itrade_campaign_publication publication WHERE publication.id=NEW.publication_id AND publication.project_id=NEW.project_id
            AND publication.enterprise_id=NEW.enterprise_id AND publication.workspace_id=NEW.workspace_id AND publication.campaign_id=NEW.campaign_id
            AND publication.source_record_id=NEW.source_record_id AND publication.synthetic=NEW.synthetic AND publication.status='published' AND publication.revision=1)))) THEN
      RAISE EXCEPTION 'invalid lead binding' USING ERRCODE='23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;

ALTER TABLE ai_itrade_marketing_task ADD COLUMN responsible_member_id text REFERENCES member_user(id) ON DELETE RESTRICT;
ALTER TABLE ai_itrade_marketing_task ADD COLUMN responsibility_revision integer NOT NULL DEFAULT 1 CHECK (responsibility_revision>0);
ALTER TABLE ai_itrade_marketing_task ADD COLUMN responsibility_updated_by text REFERENCES member_user(id) ON DELETE RESTRICT;
ALTER TABLE ai_itrade_marketing_task ADD COLUMN responsibility_updated_at timestamptz;
ALTER TABLE ai_itrade_marketing_task ADD CONSTRAINT ai_itrade_task_responsibility_check CHECK (
  (responsible_member_id IS NULL AND responsibility_revision=1 AND responsibility_updated_by IS NULL AND responsibility_updated_at IS NULL)
  OR (responsible_member_id IS NOT NULL AND responsibility_revision>=2 AND responsibility_updated_by IS NOT NULL AND responsibility_updated_at IS NOT NULL));

CREATE FUNCTION ai_itrade_task_responsibility_binding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(NEW.responsible_member_id,NEW.responsibility_revision,NEW.responsibility_updated_by,NEW.responsibility_updated_at)
    IS NOT DISTINCT FROM ROW(OLD.responsible_member_id,OLD.responsibility_revision,OLD.responsibility_updated_by,OLD.responsibility_updated_at) THEN RETURN NEW; END IF;
  IF NEW.responsibility_revision<>OLD.responsibility_revision+1 OR NEW.responsible_member_id IS NOT DISTINCT FROM OLD.responsible_member_id
    OR (to_jsonb(NEW)-ARRAY['responsible_member_id','responsibility_revision','responsibility_updated_by','responsibility_updated_at'])
      IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['responsible_member_id','responsibility_revision','responsibility_updated_by','responsibility_updated_at'])
    OR NOT EXISTS (SELECT 1 FROM ai_itrade_scoped_record record JOIN ai_itrade_record_assignment assignment ON assignment.record_id=record.id
      AND assignment.project_id=record.project_id AND assignment.enterprise_id=record.enterprise_id AND assignment.member_id=NEW.responsible_member_id
      WHERE record.id=NEW.record_id AND record.kind='marketing-task' AND record.status='active') THEN
    RAISE EXCEPTION 'invalid task responsibility transition' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ai_itrade_task_responsibility_binding BEFORE UPDATE ON ai_itrade_marketing_task
  FOR EACH ROW EXECUTE FUNCTION ai_itrade_task_responsibility_binding();

CREATE FUNCTION ai_itrade_task_responsibility_audit() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.responsibility_revision=OLD.responsibility_revision THEN RETURN NULL; END IF;
  IF NOT EXISTS (SELECT 1 FROM audit_log audit JOIN ai_itrade_scoped_record record ON record.id=NEW.record_id
    WHERE audit.module='ai-itrade-business' AND audit.action='marketing-task.handover-confirm' AND audit.status='success'
      AND audit.resource_type='marketing-task-handover' AND audit.resource_id=NEW.record_id AND audit.user_id=NEW.responsibility_updated_by
      AND audit.request_summary->>'projectId'=record.project_id AND audit.request_summary->>'enterpriseId'=record.enterprise_id
      AND audit.before_data->>'responsibleMemberId'=COALESCE(OLD.responsible_member_id,record.owner_member_id)
      AND audit.after_data->>'responsibleMemberId'=NEW.responsible_member_id AND (audit.after_data->>'revision')::integer=NEW.responsibility_revision) THEN
    RAISE EXCEPTION 'task responsibility audit missing' USING ERRCODE='23514';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER ai_itrade_task_responsibility_audit AFTER UPDATE ON ai_itrade_marketing_task
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION ai_itrade_task_responsibility_audit();

COMMIT;

