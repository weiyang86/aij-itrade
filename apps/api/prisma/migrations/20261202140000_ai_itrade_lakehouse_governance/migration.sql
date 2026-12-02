-- B24 root-reviewed additive metadata migration; synthetic own-scope exercise only.
-- Exercise JSON and immutable runs ONLY: no knowledge, publication, contact or channel ledger.
CREATE TABLE public.ai_itrade_lakehouse_governance_state (
  project_id text NOT NULL REFERENCES public.project_profile(id) ON DELETE RESTRICT, enterprise_id text NOT NULL,
  workspace_id text NOT NULL REFERENCES public.client_workspace(id) ON DELETE RESTRICT, member_id text NOT NULL REFERENCES public.member_user(id) ON DELETE RESTRICT,
  revision integer NOT NULL CHECK (revision BETWEEN 1 AND 500),
  data jsonb NOT NULL CHECK (jsonb_typeof(data)='object' AND data->>'mode'='synthetic-governance/v1'
    AND data->>'schemaVersion'='1' AND (data->>'revision')::integer=revision),
  FOREIGN KEY (project_id,enterprise_id) REFERENCES public.ai_itrade_enterprise(project_id,id) ON DELETE RESTRICT,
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
