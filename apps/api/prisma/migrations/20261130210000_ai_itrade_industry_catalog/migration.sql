-- B15 root-reviewed additive catalog metadata; original knowledge versions remain sole content owner.
BEGIN;
CREATE UNIQUE INDEX ai_itrade_enterprise_scope_mapping_key ON public.ai_itrade_enterprise(project_id,id,workspace_id);
-- No body/title/filename/file bytes, credentials, or shadow document/version truth.
CREATE TABLE public.ai_itrade_industry_batch (
  id uuid PRIMARY KEY,
  project_id text NOT NULL, enterprise_id text NOT NULL, workspace_id text NOT NULL, member_id text NOT NULL,
  industry text NOT NULL CHECK (industry IN ('sample-industry-1','sample-industry-2','sample-industry-3')),
  theme text NOT NULL CHECK (theme IN ('compliance','overseas-market','trade-operations')),
  format text NOT NULL CHECK (format IN ('csv','text')),
  idempotency_key text NOT NULL CHECK (length(idempotency_key) BETWEEN 1 AND 128),
  input_digest text NOT NULL CHECK (input_digest ~ '^[a-f0-9]{64}$'),
  status text NOT NULL CHECK (status IN ('succeeded','partial_failed','failed','all_duplicate')),
  total_rows integer NOT NULL CHECK (total_rows BETWEEN 1 AND 10),
  imported_rows integer NOT NULL CHECK (imported_rows >= 0),
  duplicate_rows integer NOT NULL CHECK (duplicate_rows >= 0),
  invalid_rows integer NOT NULL CHECK (invalid_rows >= 0),
  created_at timestamptz NOT NULL,
  CHECK (imported_rows + duplicate_rows + invalid_rows = total_rows),
  CHECK ((status='failed' AND invalid_rows=total_rows) OR
    (status='partial_failed' AND invalid_rows>0 AND invalid_rows<total_rows) OR
    (status='all_duplicate' AND duplicate_rows=total_rows) OR
    (status='succeeded' AND invalid_rows=0 AND imported_rows>0)),
  UNIQUE(project_id,enterprise_id,workspace_id,member_id,idempotency_key),
  FOREIGN KEY(project_id,enterprise_id,workspace_id) REFERENCES public.ai_itrade_enterprise(project_id,id,workspace_id) ON DELETE RESTRICT ON UPDATE CASCADE,
  FOREIGN KEY(member_id) REFERENCES public.member_user(id) ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX ai_itrade_industry_batch_scope_page ON public.ai_itrade_industry_batch
  (project_id,enterprise_id,workspace_id,member_id,created_at DESC,id);
CREATE TABLE public.ai_itrade_industry_row (
  id uuid PRIMARY KEY, batch_id uuid NOT NULL REFERENCES public.ai_itrade_industry_batch(id) ON DELETE RESTRICT,
  row_number integer NOT NULL CHECK (row_number BETWEEN 1 AND 10),
  input_digest text NOT NULL CHECK (input_digest ~ '^[a-f0-9]{64}$'),
  status text NOT NULL CHECK (status IN ('imported','duplicate','invalid')),
  document_id text, revision integer CHECK (revision > 0), checksum text, error_code text,
  CHECK ((status='invalid' AND document_id IS NULL AND revision IS NULL AND checksum IS NULL AND error_code IS NOT NULL AND error_code='INVALID_DOCUMENT_FIELDS') OR
    (status IN ('imported','duplicate') AND document_id IS NOT NULL AND revision IS NOT NULL AND checksum IS NOT NULL AND checksum ~ '^[a-f0-9]{64}$' AND error_code IS NULL)),
  UNIQUE(batch_id,row_number),
  FOREIGN KEY(document_id,revision) REFERENCES public.ai_knowledge_document_version(document_id,revision) ON DELETE RESTRICT
);
CREATE INDEX ai_itrade_industry_row_source ON public.ai_itrade_industry_row(document_id,checksum);
-- Same actor imports first acquire pg_advisory_xact_lock(hashtextextended(JSON scope,0)).
-- Combined with the unique idempotency index, same-key replay and changed-input 409 are
-- serialized; findByChecksum/create + version/audit + metadata share the original Gate tx.
-- No uniqueness on checksum: many batch rows may intentionally reference the same version.

COMMIT;
