-- REVIEW ONLY: never executed by the C worker. Root owns schema/migration/target guard.
-- Prefer existing original ai_knowledge_question.application_context for the immutable
-- single-source selection and business linkage when root can enforce exact namespace.
-- Example server-authored application_context.tradeNews, NO body/answer/query/run copies:
-- {v:1,sourceDocumentId,sourceRevision,category,sampleDate,projectId,enterpriseId,
--  actorMemberId,recordOwnerMemberId,idempotencyNamespace:"trade-news"}
-- Original question row supplies question ID, author/workspace, timestamps, request hash,
-- query/answer/citations, seven-day purge and original AiCenter binding. Fingerprint MUST
-- include sourceDocumentId/sourceRevision/question; same key with another selection =>409.
-- Original selectedSources must use EXACTLY this saved document version, never retrieve
-- the entire library then filter in the browser. Existing private app row fences remain.

-- Optional dedicated registry ONLY if the original source registration metadata cannot
-- safely carry category/sampleDate. This registry stores business metadata, NO source text.
-- Names/FKs are based on business baseline2063b08; root reviews before migration.
CREATE TABLE public.ai_itrade_trade_news_source (
  source_document_id text NOT NULL,
  source_revision integer NOT NULL CHECK (source_revision > 0),
  category text NOT NULL CHECK (category IN ('newspaper', 'industry', 'policy')),
  sample_date date NOT NULL,
  synthetic boolean NOT NULL DEFAULT true CHECK (synthetic = true),
  project_id text NOT NULL REFERENCES public.project_profile(id) ON DELETE RESTRICT,
  enterprise_id text NOT NULL REFERENCES public.ai_itrade_enterprise(id) ON DELETE RESTRICT,
  workspace_id text NOT NULL REFERENCES public.client_workspace(id) ON DELETE RESTRICT,
  actor_member_id text NOT NULL REFERENCES public.member_user(id) ON DELETE RESTRICT,
  record_owner_member_id text NOT NULL REFERENCES public.member_user(id) ON DELETE RESTRICT,
  created_at timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (source_document_id, source_revision),
  FOREIGN KEY (source_document_id, source_revision)
    REFERENCES public.ai_knowledge_document_version(document_id, revision) ON DELETE RESTRICT ON UPDATE RESTRICT
);
CREATE INDEX ai_itrade_trade_news_source_own_idx ON public.ai_itrade_trade_news_source
  (project_id, enterprise_id, workspace_id, record_owner_member_id, category, sample_date, source_document_id);
-- Root must make registrations append-only (reuse original immutable trigger pattern),
-- and read title/code/update time from original owner, never copy or accept client metadata.
-- Server rechecks original current active document.revision before every operation; immutable
-- old text availability does not permit a stale answer. New revision requires registration.
-- No shared enterprise visibility until a separately verified publication gate exists.
-- No new business question/answer/run/audit table is required. If root chooses a separate
-- business association, it stores ONLY original questionId + source/version/category/date +
-- actor/project/enterprise/record ownership + idempotency linkage, and uses original purge.
