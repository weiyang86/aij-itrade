-- B16 root-reviewed metadata migration. Original grant/session/RBAC/audit remain their unique owners.
-- Root owns formal schema/migration/DB validation. Original grant owner/table is unchanged.
-- Existing enterprise(project_id,id) unique index and original identity/session tables required.
CREATE TABLE public.ai_itrade_admin_access_request (
  id text PRIMARY KEY,
  namespace text NOT NULL,
  project_id text NOT NULL REFERENCES public.project_profile(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  enterprise_id text NOT NULL,
  workspace_id text NOT NULL REFERENCES public.client_workspace(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  applicant_sys_user_id text NOT NULL REFERENCES public.sys_user(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  target_sys_user_id text NOT NULL REFERENCES public.sys_user(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  applicant_session_id text NOT NULL REFERENCES public.admin_auth_session(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  applicant_token_version integer NOT NULL CHECK (applicant_token_version >= 0),
  applicant_transport text NOT NULL CHECK (applicant_transport IN ('cookie','bearer')),
  applicant_authority_fingerprint text NOT NULL CHECK (applicant_authority_fingerprint ~ '^[a-f0-9]{64}$'),
  target_fingerprint text NOT NULL CHECK (target_fingerprint ~ '^[a-f0-9]{64}$'),
  -- Original helper version=null means truly absent, including original history policy.
  -- Every supported request starts absent; no restoration/update request is represented here.
  before_grant_fingerprint text CHECK (before_grant_fingerprint IS NULL),
  request_key text NOT NULL CHECK (request_key ~ '^[A-Za-z0-9_-]{1,128}$'),
  request_hash text NOT NULL CHECK (request_hash ~ '^[a-f0-9]{64}$'),
  schema_version integer NOT NULL CHECK (schema_version=1),
  reason text NOT NULL CHECK (char_length(reason) BETWEEN 1 AND 1000),
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','approved','returned')),
  revision integer NOT NULL DEFAULT 1,
  created_at timestamptz(3) NOT NULL,
  expires_at timestamptz(3) NOT NULL CHECK (expires_at > created_at AND expires_at <= created_at + interval '24 hours'),
  reviewer_sys_user_id text REFERENCES public.sys_user(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  decision text CHECK (decision IN ('approve','return')),
  decision_reason text CHECK (char_length(decision_reason) BETWEEN 1 AND 1000),
  decision_key text CHECK (decision_key ~ '^[A-Za-z0-9_-]{1,128}$'),
  decision_hash text CHECK (decision_hash ~ '^[a-f0-9]{64}$'),
  decided_at timestamptz(3),
  grant_id text REFERENCES public.admin_workspace_grant(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  grant_fingerprint text CHECK (grant_fingerprint ~ '^[a-f0-9]{64}$'),
  CONSTRAINT ai_itrade_access_request_enterprise_fk FOREIGN KEY (project_id,enterprise_id,workspace_id)
    REFERENCES public.ai_itrade_enterprise(project_id,id,workspace_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT ai_itrade_access_request_not_self CHECK (applicant_sys_user_id <> target_sys_user_id),
  CONSTRAINT ai_itrade_access_request_independent CHECK
    (reviewer_sys_user_id IS NULL OR (reviewer_sys_user_id <> applicant_sys_user_id AND reviewer_sys_user_id <> target_sys_user_id)),
  CONSTRAINT ai_itrade_access_request_shape CHECK (
    (state='pending' AND revision=1 AND reviewer_sys_user_id IS NULL AND decision IS NULL AND decision_reason IS NULL
      AND decision_key IS NULL AND decision_hash IS NULL AND decided_at IS NULL AND grant_id IS NULL AND grant_fingerprint IS NULL)
    OR
    (state IN ('approved','returned') AND revision=2 AND reviewer_sys_user_id IS NOT NULL AND decision IS NOT NULL AND decision_reason IS NOT NULL
      AND decision_key IS NOT NULL AND decision_hash IS NOT NULL AND decided_at IS NOT NULL AND decided_at >= created_at
      AND ((state='approved' AND decision='approve' AND grant_id IS NOT NULL AND grant_fingerprint IS NOT NULL)
        OR (state='returned' AND decision='return' AND grant_id IS NULL AND grant_fingerprint IS NULL)))
  ),
  CONSTRAINT ai_itrade_access_request_key UNIQUE(namespace,project_id,applicant_sys_user_id,request_key)
);
CREATE UNIQUE INDEX ai_itrade_access_decision_key ON public.ai_itrade_admin_access_request
  (namespace,project_id,reviewer_sys_user_id,decision_key) WHERE decision_key IS NOT NULL;
CREATE INDEX ai_itrade_access_request_page ON public.ai_itrade_admin_access_request
  (namespace,project_id,enterprise_id,workspace_id,created_at DESC,id DESC);
CREATE INDEX ai_itrade_access_request_target ON public.ai_itrade_admin_access_request
  (namespace,project_id,workspace_id,target_sys_user_id,state);
CREATE INDEX ai_itrade_access_request_applicant_session ON public.ai_itrade_admin_access_request(applicant_session_id);
CREATE INDEX ai_itrade_access_request_grant ON public.ai_itrade_admin_access_request(grant_id) WHERE grant_id IS NOT NULL;

-- Metadata retains the originally selected Workspace even if enterprise mapping later changes.
-- Root access MUST recheck current exact enterprise<->Workspace mapping for every event/decision.
-- Original owner MUST retain evidence of historical grant removal; absence of an untracked
-- hard-deleted original row cannot prove never-granted. Root denies ambiguous history.
-- No grant/identity/session/audit copy; FK references only. No requested capability columns:
-- the module has exactly one constant requested mode, read.

CREATE FUNCTION public.ai_itrade_access_request_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF ROW(NEW.id,NEW.namespace,NEW.project_id,NEW.enterprise_id,NEW.workspace_id,NEW.applicant_sys_user_id,
    NEW.target_sys_user_id,NEW.applicant_session_id,NEW.applicant_token_version,NEW.applicant_transport,
    NEW.applicant_authority_fingerprint,NEW.target_fingerprint,NEW.before_grant_fingerprint,
    NEW.request_key,NEW.request_hash,NEW.schema_version,NEW.reason,NEW.created_at,NEW.expires_at)
    IS DISTINCT FROM ROW(OLD.id,OLD.namespace,OLD.project_id,OLD.enterprise_id,OLD.workspace_id,OLD.applicant_sys_user_id,
    OLD.target_sys_user_id,OLD.applicant_session_id,OLD.applicant_token_version,OLD.applicant_transport,
    OLD.applicant_authority_fingerprint,OLD.target_fingerprint,OLD.before_grant_fingerprint,
    OLD.request_key,OLD.request_hash,OLD.schema_version,OLD.reason,OLD.created_at,OLD.expires_at)
    OR OLD.state <> 'pending' OR NEW.state NOT IN ('approved','returned') OR OLD.revision <> 1 OR NEW.revision <> 2
  THEN RAISE EXCEPTION 'immutable access request transition' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ai_itrade_access_request_immutable BEFORE UPDATE ON public.ai_itrade_admin_access_request
  FOR EACH ROW EXECUTE FUNCTION public.ai_itrade_access_request_immutable();
