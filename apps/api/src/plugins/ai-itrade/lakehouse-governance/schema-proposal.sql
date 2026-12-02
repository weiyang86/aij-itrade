-- REVIEW ONLY. Root owns migration/schema registration and real DB validation.
-- Exercise JSON and immutable runs ONLY: no knowledge, publication, contact or channel ledger.
CREATE TABLE public.ai_itrade_lakehouse_governance_state (
  project_id text NOT NULL, enterprise_id text NOT NULL, workspace_id text NOT NULL, member_id text NOT NULL,
  revision integer NOT NULL CHECK (revision BETWEEN 1 AND 500),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object' AND data->>'mode'='synthetic-governance/v1'
    AND data->>'schemaVersion'='1' AND (data->>'revision')::integer=revision),
  PRIMARY KEY (project_id,enterprise_id,workspace_id,member_id)
);
CREATE TABLE public.ai_itrade_lakehouse_governance_run (
  id uuid PRIMARY KEY,
  project_id text NOT NULL, enterprise_id text NOT NULL, workspace_id text NOT NULL, member_id text NOT NULL,
  request_key text NOT NULL CHECK (request_key ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'),
  input_digest text NOT NULL CHECK (input_digest ~ '^[a-f0-9]{64}$'),
  revision integer NOT NULL CHECK (revision BETWEEN 1 AND 500),
  before_after_json jsonb NOT NULL CHECK (jsonb_typeof(before_after_json)='object' AND before_after_json->>'synthetic'='true'),
  actor_member_id text NOT NULL CHECK (actor_member_id=member_id), created_at timestamptz NOT NULL,
  UNIQUE (project_id,enterprise_id,workspace_id,member_id,request_key),
  UNIQUE (project_id,enterprise_id,workspace_id,member_id,revision),
  FOREIGN KEY (project_id,enterprise_id,workspace_id,member_id)
    REFERENCES public.ai_itrade_lakehouse_governance_state(project_id,enterprise_id,workspace_id,member_id) ON DELETE RESTRICT
);
-- Repository implementation follows catalog-corrections/repository.ts Prisma.sql pattern:
-- c.tx.$queryRaw/$executeRaw only; all statements filter all four scope keys.
-- lock(c): pg_advisory_xact_lock(hashtextextended(JSON.stringify([
--   'ai-itrade:lakehouse-governance',c.projectId,c.enterpriseId,c.workspaceId,c.memberId]),0))
-- Do NOT create/seed a state row in lock/read/history; GET revision0 is computed.
-- write upserts revision+data after lock; appendRun INSERT only (never UPDATE/DELETE).
-- before_after_json stores GovernanceRun wire; requestKey/inputDigest are separate columns.
-- findRun/history map DB timestamps to ISO, rejoin scope, combine columns into GovernanceRunRecord.
-- history SELECT COUNT(*) exact total + ordered revision DESC LIMIT/OFFSET, no silent cap.
-- audit(c,event): c.tx.auditLog.create, original AuditLog module='ai-itrade',
-- action='lakehouse_governance_'+event.event, userId=c.memberId, workspaceId=c.workspaceId,
-- method export ? 'GET' : 'POST', resourceType='ai_itrade_lakehouse_governance',
-- resourceId=event.runId, requestSummary={projectId,enterpriseId,mode:'synthetic-governance/v1',scope:'own'},
-- afterData={revision,runId,ruleId,total}; no raw body/requestKey/cookie/credentials in audit.
-- Every audit failure propagates. Original Gate rechecks session/rights and owns rollback/commit.
