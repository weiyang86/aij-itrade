-- Root reviewed B13: metadata-only exact original-version references; compatible additive DDL, no backfill or grant mutation.
-- B13-A REVIEW-ONLY PROPOSAL. Root owns schema, migration/DB protection, execution and original Gate/owner wiring.
-- Baseline 2063b08e8d94d5f7b36f7a348b16bbc299962be5. No copied content, evidence blocks, answers, identity, grants or audit.
-- Requires original ai_knowledge_document_version PK(document_id,revision), original member_user/enterprise/project/workspace tables.
CREATE TABLE public.ai_itrade_knowledge_share_request (
  id uuid PRIMARY KEY,
  project_id text NOT NULL REFERENCES public.project_profile(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  enterprise_id text NOT NULL,
  workspace_id text NOT NULL REFERENCES public.client_workspace(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  document_id text NOT NULL REFERENCES public.ai_knowledge_document(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  source_revision integer NOT NULL CHECK (source_revision > 0),
  source_digest varchar(64) NOT NULL CHECK (source_digest ~ '^[a-f0-9]{64}$'),
  purpose text NOT NULL CHECK (char_length(purpose) BETWEEN 1 AND 1000 AND octet_length(purpose)<=4000),
  author_member_id text NOT NULL REFERENCES public.member_user(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  applicant_member_id text NOT NULL REFERENCES public.member_user(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','returned')),
  revision integer NOT NULL DEFAULT 1 CHECK (revision BETWEEN 1 AND 4),
  created_at timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  decision text CHECK (decision IN ('approve','return')),
  decision_reason text,
  reviewer_member_id text REFERENCES public.member_user(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  decided_at timestamp(3),
  apply_key varchar(64) NOT NULL CHECK (apply_key ~ '^[a-f0-9]{64}$'),
  apply_fingerprint varchar(64) NOT NULL CHECK (apply_fingerprint ~ '^[a-f0-9]{64}$'),
  FOREIGN KEY (project_id,enterprise_id) REFERENCES public.ai_itrade_enterprise(project_id,id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  FOREIGN KEY (document_id,source_revision) REFERENCES public.ai_knowledge_document_version(document_id,revision) ON DELETE RESTRICT ON UPDATE RESTRICT,
  UNIQUE (project_id,enterprise_id,workspace_id,applicant_member_id,apply_key),
  UNIQUE (id,project_id,enterprise_id,workspace_id),
  UNIQUE (id,project_id,enterprise_id,workspace_id,document_id,source_revision,source_digest),
  CHECK ((status='pending' AND revision=1 AND decision IS NULL AND decision_reason IS NULL AND reviewer_member_id IS NULL AND decided_at IS NULL)
    OR (status IN ('approved','returned') AND revision>=2 AND decision=CASE WHEN status='approved' THEN 'approve' ELSE 'return' END
      AND decision_reason IS NOT NULL AND char_length(decision_reason) BETWEEN 1 AND 1000 AND octet_length(decision_reason)<=4000
      AND reviewer_member_id IS NOT NULL AND reviewer_member_id<>author_member_id AND reviewer_member_id<>applicant_member_id AND decided_at IS NOT NULL)),
  CHECK (status<>'returned' OR revision=2)
);
CREATE INDEX ai_itrade_knowledge_share_request_queue_idx ON public.ai_itrade_knowledge_share_request
  (project_id,enterprise_id,workspace_id,status,created_at DESC,id DESC);

CREATE TABLE public.ai_itrade_knowledge_share_publication (
  id uuid PRIMARY KEY,
  request_id uuid NOT NULL UNIQUE,
  project_id text NOT NULL, enterprise_id text NOT NULL, workspace_id text NOT NULL,
  document_id text NOT NULL, source_revision integer NOT NULL, source_digest varchar(64) NOT NULL,
  status text NOT NULL DEFAULT 'published' CHECK (status IN ('published','withdrawn')),
  current boolean NOT NULL DEFAULT true,
  revision integer NOT NULL DEFAULT 1 CHECK (revision BETWEEN 1 AND 3),
  published_by_member_id text NOT NULL REFERENCES public.member_user(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  published_at timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  withdrawn_by_member_id text REFERENCES public.member_user(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  withdrawn_at timestamp(3), withdrawal_reason text,
  FOREIGN KEY (request_id,project_id,enterprise_id,workspace_id,document_id,source_revision,source_digest)
    REFERENCES public.ai_itrade_knowledge_share_request(id,project_id,enterprise_id,workspace_id,document_id,source_revision,source_digest) ON DELETE RESTRICT ON UPDATE RESTRICT,
  CHECK ((status='published' AND withdrawn_by_member_id IS NULL AND withdrawn_at IS NULL AND withdrawal_reason IS NULL)
    OR (status='withdrawn' AND NOT current AND withdrawn_by_member_id IS NOT NULL AND withdrawn_at IS NOT NULL
      AND withdrawal_reason IS NOT NULL AND char_length(withdrawal_reason) BETWEEN 1 AND 1000 AND octet_length(withdrawal_reason)<=4000))
);
-- Superseding v1 marks it current=false but retains its immutable approved reference/history; withdrawal never restores a previous pointer.
CREATE UNIQUE INDEX ai_itrade_knowledge_share_current_key ON public.ai_itrade_knowledge_share_publication
  (project_id,enterprise_id,workspace_id,document_id) WHERE current;

CREATE TABLE public.ai_itrade_knowledge_share_operation (
  project_id text NOT NULL, enterprise_id text NOT NULL, workspace_id text NOT NULL,
  actor_member_id text NOT NULL REFERENCES public.member_user(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  kind text NOT NULL CHECK (kind IN ('publish','withdraw')),
  key varchar(64) NOT NULL CHECK (key ~ '^[a-f0-9]{64}$'),
  fingerprint varchar(64) NOT NULL CHECK (fingerprint ~ '^[a-f0-9]{64}$'),
  request_id uuid NOT NULL,
  created_at timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (project_id,enterprise_id,workspace_id,actor_member_id,kind,key),
  FOREIGN KEY (request_id,project_id,enterprise_id,workspace_id)
    REFERENCES public.ai_itrade_knowledge_share_request(id,project_id,enterprise_id,workspace_id) ON DELETE RESTRICT ON UPDATE RESTRICT
);

-- Freeze submitted source/purpose/actors and the first decision; publishing changes only request.revision.
CREATE FUNCTION public.ai_itrade_knowledge_share_request_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'UPDATE' THEN RAISE EXCEPTION 'share request history is immutable' USING ERRCODE='23514'; END IF;
  IF (to_jsonb(NEW)-ARRAY['status','revision','decision','decision_reason','reviewer_member_id','decided_at'])
    IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','revision','decision','decision_reason','reviewer_member_id','decided_at'])
    OR NEW.revision<>OLD.revision+1 THEN
    RAISE EXCEPTION 'share request binding is immutable' USING ERRCODE='23514';
  END IF;
  IF OLD.status<>'pending' AND (NEW.status IS DISTINCT FROM OLD.status OR NEW.decision IS DISTINCT FROM OLD.decision
    OR NEW.decision_reason IS DISTINCT FROM OLD.decision_reason OR NEW.reviewer_member_id IS DISTINCT FROM OLD.reviewer_member_id
    OR NEW.decided_at IS DISTINCT FROM OLD.decided_at) THEN
    RAISE EXCEPTION 'share decision is immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ai_itrade_knowledge_share_request_guard BEFORE UPDATE OR DELETE ON public.ai_itrade_knowledge_share_request
  FOR EACH ROW EXECUTE FUNCTION public.ai_itrade_knowledge_share_request_guard();

CREATE FUNCTION public.ai_itrade_knowledge_share_publication_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP='INSERT' THEN
    IF NOT NEW.current OR NEW.status<>'published' OR NEW.revision<>1 OR NOT EXISTS (
      SELECT 1 FROM public.ai_itrade_knowledge_share_request r WHERE r.id=NEW.request_id
        AND r.project_id=NEW.project_id AND r.enterprise_id=NEW.enterprise_id AND r.workspace_id=NEW.workspace_id
        AND r.status='approved' AND r.decision='approve' AND r.reviewer_member_id<>r.author_member_id AND r.reviewer_member_id<>r.applicant_member_id
        AND (NEW.published_by_member_id=r.author_member_id OR NEW.published_by_member_id=r.applicant_member_id)) THEN
      RAISE EXCEPTION 'publication requires approved own source reference' USING ERRCODE='23514';
    END IF;
    RETURN NEW;
  END IF;
  IF TG_OP<>'UPDATE' THEN RAISE EXCEPTION 'publication history is immutable' USING ERRCODE='23514'; END IF;
  IF (to_jsonb(NEW)-ARRAY['status','current','revision','withdrawn_by_member_id','withdrawn_at','withdrawal_reason'])
    IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','current','revision','withdrawn_by_member_id','withdrawn_at','withdrawal_reason'])
    OR NEW.revision<>OLD.revision+1 OR OLD.status='withdrawn' OR NEW.current
    OR (NOT OLD.current AND NEW.status<>'withdrawn') THEN
    RAISE EXCEPTION 'publication binding/withdrawal is immutable' USING ERRCODE='23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ai_itrade_knowledge_share_publication_guard BEFORE INSERT OR UPDATE OR DELETE ON public.ai_itrade_knowledge_share_publication
  FOR EACH ROW EXECUTE FUNCTION public.ai_itrade_knowledge_share_publication_guard();
CREATE FUNCTION public.ai_itrade_knowledge_share_history_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'knowledge share history is immutable' USING ERRCODE='23514'; END;
$$;
CREATE TRIGGER ai_itrade_knowledge_share_operation_immutable BEFORE UPDATE OR DELETE ON public.ai_itrade_knowledge_share_operation
  FOR EACH ROW EXECUTE FUNCTION public.ai_itrade_knowledge_share_history_immutable();
CREATE TRIGGER ai_itrade_knowledge_share_request_no_truncate BEFORE TRUNCATE ON public.ai_itrade_knowledge_share_request
  FOR EACH STATEMENT EXECUTE FUNCTION public.ai_itrade_knowledge_share_history_immutable();
CREATE TRIGGER ai_itrade_knowledge_share_publication_no_truncate BEFORE TRUNCATE ON public.ai_itrade_knowledge_share_publication
  FOR EACH STATEMENT EXECUTE FUNCTION public.ai_itrade_knowledge_share_history_immutable();
CREATE TRIGGER ai_itrade_knowledge_share_operation_no_truncate BEFORE TRUNCATE ON public.ai_itrade_knowledge_share_operation
  FOR EACH STATEMENT EXECUTE FUNCTION public.ai_itrade_knowledge_share_history_immutable();

-- ROOT REQUIRED BEFORE ACCEPTANCE:
-- * Review original FK names/types and composite enterprise/project/workspace binding under the host's existing DDL policy;
--   this proposal's FKs/history triggers are not a substitute for live Gate/owner authorization. Original app role must not bypass DDL protections.
-- * Same original Gate tx: original lifecycle -> enterprise/member/session/RBAC -> original source -> idempotency advisory -> document advisory -> request -> publication.
--   Multi-source reads lock originals by sorted document ID before taking metadata document locks in that same order.
--   Source adapter must NOT hold metadata row locks before these advisories (share-to-update upgrades can deadlock).
-- * Original current source must remain active/not-deleted and application='ai-itrade'/enterprise/Workspace/author must match.
--   Approved original version is exact and digest checked. Never require current_revision=approved_revision for published v1.
-- * Explicit review AND operate, deny author/applicant self-review. Publish/withdraw require operate+publish+manage and own author/applicant.
-- * Writes plus original AuditLog succeed/rollback together, recheck live session/grants after callback; no recover-after-aborted-tx SQL.
-- * The original private/all-Workspace routes remain closed. No question, answer, Job/Run/cost or vector changes here.
