-- Root reviewed B13: metadata references ONLY. Original aij-ai retains body, versions,
-- questions/answers, retention/purge, Run/Trace and audit. No backfill or grant changes.
CREATE TABLE public.ai_itrade_trade_news_source (
  source_document_id text NOT NULL,
  source_revision integer NOT NULL CHECK (source_revision > 0),
  category text NOT NULL CHECK (category IN ('newspaper','industry','policy')),
  sample_date date NOT NULL,
  synthetic boolean NOT NULL DEFAULT true CHECK (synthetic = true),
  project_id text NOT NULL REFERENCES public.project_profile(id) ON DELETE RESTRICT,
  enterprise_id text NOT NULL REFERENCES public.ai_itrade_enterprise(id) ON DELETE RESTRICT,
  workspace_id text NOT NULL REFERENCES public.client_workspace(id) ON DELETE RESTRICT,
  owner_member_id text NOT NULL REFERENCES public.member_user(id) ON DELETE RESTRICT,
  created_at timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(source_document_id,source_revision),
  FOREIGN KEY(source_document_id,source_revision) REFERENCES public.ai_knowledge_document_version(document_id,revision) ON DELETE RESTRICT
);
CREATE INDEX ai_itrade_trade_news_source_scope_idx ON public.ai_itrade_trade_news_source
  (project_id,enterprise_id,workspace_id,owner_member_id,category,sample_date);
CREATE TABLE public.ai_itrade_trade_news_question (
  question_id text PRIMARY KEY REFERENCES public.ai_knowledge_question(id) ON DELETE CASCADE,
  source_document_id text NOT NULL,
  source_revision integer NOT NULL,
  created_at timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY(source_document_id,source_revision) REFERENCES public.ai_itrade_trade_news_source(source_document_id,source_revision) ON DELETE RESTRICT
);
CREATE TRIGGER ai_itrade_news_source_immutable BEFORE UPDATE OR DELETE ON public.ai_itrade_trade_news_source
  FOR EACH ROW EXECUTE FUNCTION public.ai_knowledge_document_version_immutable();
CREATE TRIGGER ai_itrade_news_question_immutable BEFORE UPDATE ON public.ai_itrade_trade_news_question
  FOR EACH ROW EXECUTE FUNCTION public.ai_knowledge_document_version_immutable();
