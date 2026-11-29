-- REVIEW ONLY. Root owns schema/migration/DB execution and generic endpoint fences.
-- Target: original aij-ai tables, never a second enterprise knowledge store.
-- No backfill of generic document history: application_code NULL keeps old contract.
ALTER TABLE public.ai_knowledge_document
  ADD COLUMN application_code text,
  ADD COLUMN application_scope_id text,
  ADD COLUMN revision integer NOT NULL DEFAULT 1,
  ADD CONSTRAINT ai_knowledge_document_application_pair_ck CHECK
    ((application_code IS NULL AND application_scope_id IS NULL) OR
     (application_code IS NOT NULL AND application_code = 'ai-itrade' AND application_scope_id IS NOT NULL)),
  ADD CONSTRAINT ai_knowledge_document_revision_ck CHECK (revision > 0);
CREATE INDEX ai_knowledge_document_application_own_idx
  ON public.ai_knowledge_document (workspace_id, application_code, application_scope_id, created_by_member_id, status, created_at)
  WHERE deleted_at IS NULL;

CREATE TABLE public.ai_knowledge_document_version (
  document_id text NOT NULL REFERENCES public.ai_knowledge_document(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  revision integer NOT NULL CHECK (revision > 0),
  title text NOT NULL,
  content text NOT NULL,
  status text NOT NULL CHECK (status IN ('active', 'inactive')),
  source_filename text,
  source_checksum char(64),
  actor_member_id text NOT NULL REFERENCES public.member_user(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  created_at timestamp(3) NOT NULL,
  PRIMARY KEY (document_id, revision)
);
CREATE FUNCTION public.ai_knowledge_document_version_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'ai_knowledge_document_version is immutable' USING ERRCODE = '23514';
END;
$$;
CREATE TRIGGER ai_knowledge_document_version_no_update_delete
  BEFORE UPDATE OR DELETE ON public.ai_knowledge_document_version
  FOR EACH ROW EXECUTE FUNCTION public.ai_knowledge_document_version_immutable();
CREATE TRIGGER ai_knowledge_document_version_no_truncate
  BEFORE TRUNCATE ON public.ai_knowledge_document_version
  FOR EACH STATEMENT EXECUTE FUNCTION public.ai_knowledge_document_version_immutable();
-- Root retains existing application-role DDL restrictions; the DB owner can alter triggers.

ALTER TABLE public.ai_knowledge_question
  ADD COLUMN application_code text,
  ADD COLUMN application_scope_id text,
  ADD COLUMN application_context jsonb,
  ADD COLUMN ai_run_id text REFERENCES public.ai_agent_run(id) ON DELETE RESTRICT ON UPDATE RESTRICT,
  ADD CONSTRAINT ai_knowledge_question_application_pair_ck CHECK
    ((application_code IS NULL AND application_scope_id IS NULL) OR
     (application_code IS NOT NULL AND application_code = 'ai-itrade' AND application_scope_id IS NOT NULL AND application_context IS NOT NULL));
CREATE UNIQUE INDEX ai_knowledge_question_ai_run_key ON public.ai_knowledge_question(ai_run_id) WHERE ai_run_id IS NOT NULL;
CREATE INDEX ai_knowledge_question_application_own_idx
  ON public.ai_knowledge_question (workspace_id, application_code, application_scope_id, member_id, created_at)
  WHERE deleted_at IS NULL;

-- REQUIRED ROOT CODE (not SQL substitutes):
-- 1. EVERY legacy generic document/question list/read/query/update/source/citation/
--    evaluation/execute path excludes application_code IS NOT NULL private rows.
--    Original global expiry purge still scrubs ALL original question rows.
-- 2. AiKnowledgeService constructs this helper with the extracted original
--    importDocument parser and delegates within the enterprise Gate's SAME tx.
-- 3. Root verifies original AiCenter Run.project/workspace/member/agent/input and
--    Run.jobId exactly before bindRun, and verifies authoritative Trace/result
--    before settleQuestion. The FK alone cannot establish this ownership.
-- 4. Root keeps questionsEnabled=false until complete real success/refusal,
--    stale/deleted/revoked sources and original budget/trace/retention acceptance.
