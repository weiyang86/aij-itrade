-- PROPOSAL ONLY. Root owns review, schema/migration registration and isolated DB verification.
-- References original trade/file owners; no bytes, extracted text, draft or duplicate source rows.
CREATE TABLE public.ai_itrade_trade_pdf_import (
  id UUID PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES public.project_profile(id) ON DELETE RESTRICT,
  enterprise_id TEXT NOT NULL,
  workspace_id TEXT NOT NULL REFERENCES public.client_workspace(id) ON DELETE RESTRICT,
  member_id TEXT NOT NULL REFERENCES public.member_user(id) ON DELETE RESTRICT,
  record_id TEXT NOT NULL REFERENCES public.ai_itrade_trade_document(record_id) ON DELETE RESTRICT,
  source_revision INTEGER NOT NULL CHECK (source_revision BETWEEN 1 AND 2147483646),
  file_asset_id TEXT NOT NULL REFERENCES public.file_asset(id) ON DELETE RESTRICT,
  checksum CHAR(64) NOT NULL CHECK (checksum ~ '^[a-f0-9]{64}$'),
  content_checksum CHAR(64) NOT NULL CHECK (content_checksum ~ '^[a-f0-9]{64}$'),
  document_type TEXT NOT NULL CHECK (document_type IN ('contract','invoice','packing-list','customs','other')),
  parser_version TEXT NOT NULL CHECK (parser_version = 'pdfjs-dist@6.5.438'),
  page_count INTEGER NOT NULL CHECK (page_count BETWEEN 1 AND 20),
  page_ranges JSONB NOT NULL CHECK (jsonb_typeof(page_ranges)='array' AND jsonb_array_length(page_ranges)=page_count),
  idempotency_key VARCHAR(128) NOT NULL CHECK (idempotency_key ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'),
  request_fingerprint CHAR(64) NOT NULL CHECK (request_fingerprint ~ '^[a-f0-9]{64}$'),
  synthetic BOOLEAN NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (project_id,enterprise_id) REFERENCES public.ai_itrade_enterprise(project_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (project_id,enterprise_id,record_id) REFERENCES public.ai_itrade_scoped_record(project_id,enterprise_id,id) ON DELETE RESTRICT,
  FOREIGN KEY (record_id,source_revision) REFERENCES public.ai_itrade_trade_document_version(record_id,revision) ON DELETE RESTRICT,
  FOREIGN KEY (workspace_id,member_id) REFERENCES public.client_workspace_membership(workspace_id,member_id) ON DELETE RESTRICT,
  UNIQUE (project_id,enterprise_id,workspace_id,member_id,idempotency_key),
  UNIQUE (record_id,source_revision)
);
CREATE INDEX ai_itrade_trade_pdf_import_created_idx ON public.ai_itrade_trade_pdf_import
  (project_id,enterprise_id,workspace_id,created_at DESC,id DESC);

CREATE FUNCTION public.ai_itrade_trade_pdf_import_guard() RETURNS trigger LANGUAGE plpgsql AS $b17$
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Trade PDF source mapping is immutable' USING ERRCODE='55000';
  END IF;
  -- Composite record/enterprise/version FKs plus insert-time original file/scope qualification.
  -- This supplements, never replaces, root current session/member/grant and file audit checks.
  IF NOT EXISTS (
    SELECT 1 FROM public.ai_itrade_scoped_record r
      JOIN public.ai_itrade_enterprise e ON e.project_id=r.project_id AND e.id=r.enterprise_id
      JOIN public.ai_itrade_trade_document d ON d.record_id=r.id
      JOIN public.ai_itrade_trade_document_version v ON v.record_id=d.record_id AND v.revision=NEW.source_revision
      JOIN public.file_asset f ON f.id=d.file_asset_id
    WHERE r.id=NEW.record_id AND r.project_id=NEW.project_id AND r.enterprise_id=NEW.enterprise_id
      AND e.workspace_id=NEW.workspace_id AND e.status='active' AND e.synthetic=NEW.synthetic
      AND r.kind='trade-document' AND r.status='active' AND r.owner_member_id=NEW.member_id AND r.synthetic=NEW.synthetic
      AND d.source_mode='file' AND d.file_asset_id=NEW.file_asset_id
      AND f.project_id=NEW.project_id AND f.owner_type='user' AND f.owner_id=NEW.member_id AND f.uploader_id=NEW.member_id
      AND f.workspace_id IS NULL AND f.plugin_code IS NULL AND f.status='active' AND f.deleted_at IS NULL
      AND f.mime_type='application/pdf' AND f.size BETWEEN 1 AND 5242880 AND f.checksum=NEW.checksum
      AND v.draft->>'documentType'=NEW.document_type AND jsonb_typeof(v.draft->'text')='string'
      AND length(btrim(v.draft->>'text'))>0 AND octet_length(v.draft->>'text')<=6000
  ) THEN RAISE EXCEPTION 'Invalid original trade PDF source mapping' USING ERRCODE='23514'; END IF;
  RETURN NEW;
END; $b17$;
CREATE TRIGGER ai_itrade_trade_pdf_import_guard BEFORE INSERT OR UPDATE OR DELETE
  ON public.ai_itrade_trade_pdf_import FOR EACH ROW EXECUTE FUNCTION public.ai_itrade_trade_pdf_import_guard();
CREATE TRIGGER ai_itrade_trade_pdf_import_no_truncate BEFORE TRUNCATE
  ON public.ai_itrade_trade_pdf_import FOR EACH STATEMENT EXECUTE FUNCTION public.ai_itrade_trade_pdf_import_guard();

-- Root: serialize original createInTransaction + metadata + file audit + BusinessAccess audit in one tx.
-- Lock/recheck current session/member/enterprise, file bytes/checksum and exact original version before INSERT.
-- Scope idempotency lock by [project,enterprise,workspace,member,key]; fingerprint binds file/checksum/type.
-- Every historical/replay/list read requalifies original BusinessAccess and FileAsset, loads ONLY the
-- exact version draft.text, verifies stored content_checksum and complete UTF-16 page coverage in TS.
-- Root must validate final original saved version before commit; serializer failures after commit are too late.
