-- B19 root-reviewed migration: exact source references and immutable correction metadata. Original batch and row remain immutable.
CREATE TABLE public.ai_itrade_catalog_correction_attempt (
  id uuid PRIMARY KEY,
  row_id uuid NOT NULL REFERENCES public.ai_itrade_industry_row(id) ON DELETE RESTRICT,
  attempt_number integer NOT NULL CHECK (attempt_number BETWEEN 1 AND 3),
  idempotency_key text NOT NULL CHECK (idempotency_key ~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$'),
  input_digest text NOT NULL CHECK (input_digest ~ '^[a-f0-9]{64}$'),
  status text NOT NULL CHECK (status IN ('imported','duplicate','failed')),
  document_id text, revision integer CHECK (revision > 0), checksum text, error_code text,
  created_at timestamptz NOT NULL,
  CHECK ((status='failed' AND document_id IS NULL AND revision IS NULL AND checksum IS NULL AND error_code IS NOT NULL AND error_code='INVALID_DOCUMENT_FIELDS') OR
    (status IN ('imported','duplicate') AND document_id IS NOT NULL AND revision IS NOT NULL AND checksum IS NOT NULL AND checksum ~ '^[a-f0-9]{64}$' AND error_code IS NULL)),
  UNIQUE(row_id,attempt_number), UNIQUE(row_id,idempotency_key),
  FOREIGN KEY(document_id,revision) REFERENCES public.ai_knowledge_document_version(document_id,revision) ON DELETE RESTRICT
);
CREATE UNIQUE INDEX ai_itrade_catalog_correction_resolved ON public.ai_itrade_catalog_correction_attempt(row_id) WHERE status IN ('imported','duplicate');
-- Own scope derives from original row/batch. Original catalog actor lock serializes
-- imports and correction key/CAS/count checks; Gate owns source + attempt + audit tx.
-- No raw input/body/title/author/permission truth is stored in this metadata table.
