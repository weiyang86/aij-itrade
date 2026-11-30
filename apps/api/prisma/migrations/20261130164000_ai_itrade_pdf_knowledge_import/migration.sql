-- Root reviewed B14: append-only metadata references original FileAsset and immutable knowledge version.
-- PROPOSAL ONLY: root reviews/owns Prisma, migration, actual Gate transaction and DB verification.
-- No body/file bytes and no replacement KnowledgeDocument/FileAsset. Existing parent IDs are TEXT;
-- only the new business metadata ID is UUID. An uploaded FileAsset's value is UUID but its column is TEXT.
CREATE TABLE public.ai_itrade_pdf_knowledge_import (
  id UUID PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES public.project_profile(id) ON DELETE RESTRICT,
  enterprise_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES public.client_workspace(id) ON DELETE RESTRICT,
  member_id TEXT NOT NULL REFERENCES public.member_user(id) ON DELETE RESTRICT,
  file_asset_id TEXT NOT NULL REFERENCES public.file_asset(id) ON DELETE RESTRICT,
  checksum CHAR(64) NOT NULL CHECK (checksum ~ '^[a-f0-9]{64}$'),
  document_id TEXT NOT NULL REFERENCES public.ai_knowledge_document(id) ON DELETE RESTRICT,
  source_revision INTEGER NOT NULL CHECK (source_revision > 0),
  parser_version VARCHAR(64) NOT NULL,
  page_count INTEGER NOT NULL CHECK (page_count BETWEEN 1 AND 20),
  page_ranges JSONB NOT NULL CHECK (jsonb_typeof(page_ranges) = 'array' AND jsonb_array_length(page_ranges) = page_count),
  idempotency_key VARCHAR(128) NOT NULL,
  request_fingerprint CHAR(64) NOT NULL CHECK (request_fingerprint ~ '^[a-f0-9]{64}$'),
  actor_member_id TEXT NOT NULL REFERENCES public.member_user(id) ON DELETE RESTRICT,
  created_at TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id, enterprise_id) REFERENCES public.ai_itrade_enterprise(project_id, id) ON DELETE RESTRICT,
  FOREIGN KEY (workspace_id, member_id) REFERENCES public.client_workspace_membership(workspace_id, member_id) ON DELETE RESTRICT,
  FOREIGN KEY (document_id, source_revision) REFERENCES public.ai_knowledge_document_version(document_id, revision) ON DELETE RESTRICT,
  UNIQUE (project_id, enterprise_id, workspace_id, member_id, idempotency_key),
  UNIQUE (document_id, source_revision),
  CHECK (actor_member_id = member_id)
);
CREATE INDEX ai_itrade_pdf_import_own_created_idx ON public.ai_itrade_pdf_knowledge_import
  (project_id, enterprise_id, workspace_id, member_id, created_at DESC, id DESC);
-- Original Gate additionally verifies live project-enterprise-workspace association, current
-- membership/session/permissions, FileAsset ownership/status/checksum, original own active document
-- and exact immutable version. FK existence alone is never authorization or historical-read eligibility.
-- The root owner validates page sequence/ranges against the FINAL original stored content, takes
-- an idempotency lock before original create, and commits metadata + original create in the SAME tx.

CREATE FUNCTION public.ai_itrade_pdf_import_immutable() RETURNS trigger LANGUAGE plpgsql AS $b14$
BEGIN RAISE EXCEPTION 'PDF import metadata is immutable'; END; $b14$;
CREATE TRIGGER ai_itrade_pdf_import_immutable BEFORE UPDATE OR DELETE ON public.ai_itrade_pdf_knowledge_import
  FOR EACH ROW EXECUTE FUNCTION public.ai_itrade_pdf_import_immutable();
