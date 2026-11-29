-- C1 proposal ONLY: root reviews/migrates; worker never runs DB writes.
-- No change to campaign.status, identity, permission or AuditLog owners.
BEGIN;
CREATE TABLE ai_itrade_campaign_review (
  id text PRIMARY KEY,
  project_id text NOT NULL,
  enterprise_id text NOT NULL,
  campaign_id text NOT NULL,
  campaign_revision integer NOT NULL CHECK (campaign_revision BETWEEN 1 AND 1000),
  source_record_id text NOT NULL,
  generation_id text NOT NULL,
  source_task_revision integer NOT NULL CHECK (source_task_revision > 0),
  result_revision integer NOT NULL CHECK (result_revision BETWEEN 1 AND 1000),
  template_hash text NOT NULL CHECK (template_hash ~ '^[a-f0-9]{64}$'),
  template jsonb NOT NULL,
  synthetic boolean NOT NULL,
  created_by_member_id text NOT NULL REFERENCES member_user(id) ON DELETE RESTRICT,
  submitted_by_member_id text NOT NULL REFERENCES member_user(id) ON DELETE RESTRICT,
  submitted_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  idempotency_key text NOT NULL CHECK (idempotency_key ~ '^[a-f0-9]{64}$'),
  request_hash text NOT NULL CHECK (request_hash ~ '^[a-f0-9]{64}$'),
  UNIQUE (campaign_id,campaign_revision),
  UNIQUE (project_id,enterprise_id,submitted_by_member_id,idempotency_key),
  UNIQUE (project_id,enterprise_id,id),
  FOREIGN KEY (campaign_id,campaign_revision) REFERENCES ai_itrade_campaign_version(campaign_id,revision) ON DELETE RESTRICT,
  FOREIGN KEY (project_id,enterprise_id,source_record_id) REFERENCES ai_itrade_scoped_record(project_id,enterprise_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (source_record_id,source_task_revision) REFERENCES ai_itrade_marketing_task_version(record_id,revision) ON DELETE RESTRICT,
  FOREIGN KEY (generation_id,result_revision) REFERENCES ai_itrade_marketing_result_version(generation_id,revision) ON DELETE RESTRICT
);
CREATE INDEX ai_itrade_campaign_review_list_idx ON ai_itrade_campaign_review(project_id,enterprise_id,submitted_at DESC,id DESC);

CREATE TABLE ai_itrade_campaign_review_decision (
  review_id text PRIMARY KEY,
  project_id text NOT NULL,
  enterprise_id text NOT NULL,
  decision_revision integer NOT NULL CHECK (decision_revision=1),
  decision text NOT NULL CHECK (decision IN ('approved','returned')),
  reason text NOT NULL CHECK (length(btrim(reason)) BETWEEN 1 AND 2000),
  reviewer_member_id text NOT NULL REFERENCES member_user(id) ON DELETE RESTRICT,
  decided_at timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP,
  idempotency_key text NOT NULL CHECK (idempotency_key ~ '^[a-f0-9]{64}$'),
  request_hash text NOT NULL CHECK (request_hash ~ '^[a-f0-9]{64}$'),
  UNIQUE (project_id,enterprise_id,reviewer_member_id,idempotency_key),
  FOREIGN KEY (project_id,enterprise_id,review_id) REFERENCES ai_itrade_campaign_review(project_id,enterprise_id,id) ON DELETE RESTRICT
);

CREATE FUNCTION ai_itrade_campaign_review_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'immutable campaign review application or decision' USING ERRCODE='55000'; END $$;
CREATE TRIGGER ai_itrade_campaign_review_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON ai_itrade_campaign_review
  FOR EACH STATEMENT EXECUTE FUNCTION ai_itrade_campaign_review_immutable();
CREATE TRIGGER ai_itrade_campaign_review_decision_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON ai_itrade_campaign_review_decision
  FOR EACH STATEMENT EXECUTE FUNCTION ai_itrade_campaign_review_immutable();

CREATE FUNCTION ai_itrade_campaign_review_binding() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE c ai_itrade_campaign%ROWTYPE; v jsonb; tr integer; gr integer;
BEGIN
  SELECT * INTO STRICT c FROM ai_itrade_campaign WHERE id=NEW.campaign_id FOR SHARE;
  SELECT template INTO STRICT v FROM ai_itrade_campaign_version WHERE campaign_id=c.id AND revision=NEW.campaign_revision;
  SELECT revision INTO STRICT tr FROM ai_itrade_marketing_task WHERE record_id=c.source_record_id FOR SHARE;
  SELECT result_revision INTO STRICT gr FROM ai_itrade_marketing_generation WHERE id=c.generation_id AND status='succeeded' FOR SHARE;
  IF ROW(NEW.project_id,NEW.enterprise_id,NEW.source_record_id,NEW.generation_id,NEW.source_task_revision,NEW.result_revision,NEW.synthetic,NEW.created_by_member_id)
    IS DISTINCT FROM ROW(c.project_id,c.enterprise_id,c.source_record_id,c.generation_id,c.source_task_revision,c.result_revision,c.synthetic,c.created_by_member_id)
    OR c.status<>'draft' OR c.revision<>NEW.campaign_revision OR tr<>c.source_task_revision OR gr<>c.result_revision OR NEW.template IS DISTINCT FROM v THEN
    RAISE EXCEPTION 'invalid campaign review binding' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ai_itrade_campaign_review_binding BEFORE INSERT ON ai_itrade_campaign_review
  FOR EACH ROW EXECUTE FUNCTION ai_itrade_campaign_review_binding();

CREATE FUNCTION ai_itrade_campaign_review_decision_binding() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE a ai_itrade_campaign_review%ROWTYPE; c ai_itrade_campaign%ROWTYPE; tr integer; gr integer;
BEGIN
  SELECT * INTO STRICT a FROM ai_itrade_campaign_review WHERE id=NEW.review_id;
  SELECT * INTO STRICT c FROM ai_itrade_campaign WHERE id=a.campaign_id FOR SHARE;
  SELECT revision INTO STRICT tr FROM ai_itrade_marketing_task WHERE record_id=c.source_record_id FOR SHARE;
  SELECT result_revision INTO STRICT gr FROM ai_itrade_marketing_generation WHERE id=c.generation_id AND status='succeeded' FOR SHARE;
  IF ROW(NEW.project_id,NEW.enterprise_id) IS DISTINCT FROM ROW(a.project_id,a.enterprise_id)
    OR NEW.reviewer_member_id IN (a.created_by_member_id,a.submitted_by_member_id)
    OR c.status<>'draft' OR c.revision<>a.campaign_revision OR tr<>a.source_task_revision OR gr<>a.result_revision THEN
    RAISE EXCEPTION 'invalid or self campaign review decision' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ai_itrade_campaign_review_decision_binding BEFORE INSERT ON ai_itrade_campaign_review_decision
  FOR EACH ROW EXECUTE FUNCTION ai_itrade_campaign_review_decision_binding();
COMMIT;
