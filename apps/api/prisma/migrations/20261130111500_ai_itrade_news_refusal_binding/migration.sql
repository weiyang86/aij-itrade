-- B13 compatibility only: earlier single-source refusals recorded no citation and therefore
-- no selectedSource. The B13 business association + original immutable version prove selection.
-- Preserve all original text/state/timestamps/Run/budget; never touch unrelated knowledge history.
UPDATE public.ai_knowledge_question q
SET application_context=jsonb_set(q.application_context,'{selectedSource}',jsonb_build_object(
  'documentId',s.source_document_id,'revision',s.source_revision,
  'updatedAt',to_char(v.created_at,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')),true)
FROM public.ai_itrade_trade_news_question n
JOIN public.ai_itrade_trade_news_source s ON s.source_document_id=n.source_document_id AND s.source_revision=n.source_revision
JOIN public.ai_knowledge_document_version v ON v.document_id=s.source_document_id AND v.revision=s.source_revision
JOIN public.ai_knowledge_document d ON d.id=s.source_document_id
WHERE q.id=n.question_id AND q.status='refused' AND q.ai_run_id IS NULL
  AND q.application_code='ai-itrade' AND q.application_scope_id=s.enterprise_id
  AND q.workspace_id=s.workspace_id AND q.member_id=s.owner_member_id
  AND d.workspace_id=s.workspace_id AND d.application_code='ai-itrade' AND d.application_scope_id=s.enterprise_id
  AND d.created_by_member_id=s.owner_member_id
  AND q.application_context->>'projectId'=s.project_id AND q.application_context->>'enterpriseId'=s.enterprise_id
  AND q.application_context->'claims'->>'sub'=s.owner_member_id
  AND q.application_context->'selectedSource' IS NULL
  AND CASE WHEN jsonb_typeof(q.application_context->'sources')='array' THEN jsonb_array_length(q.application_context->'sources')=0 ELSE false END;
