-- B6 root-reviewed additive document details; existing record and FileAsset owners retained.
BEGIN;
CREATE TABLE ai_itrade_trade_document (
  record_id TEXT PRIMARY KEY REFERENCES ai_itrade_scoped_record(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  file_asset_id TEXT NULL REFERENCES file_asset(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  source_mode TEXT NOT NULL CHECK (source_mode IN ('text', 'file')),
  revision INTEGER NOT NULL CHECK (revision >= 1),
  draft JSONB NOT NULL CHECK (jsonb_typeof(draft) = 'object'),
  step INTEGER NOT NULL CHECK (step BETWEEN 1 AND 5),
  updated_by TEXT NOT NULL REFERENCES member_user(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT ai_itrade_trade_document_source_file_check CHECK (
    (source_mode = 'file' AND file_asset_id IS NOT NULL) OR
    (source_mode = 'text' AND file_asset_id IS NULL)
  )
);
CREATE TABLE ai_itrade_trade_document_version (
  record_id TEXT NOT NULL REFERENCES ai_itrade_trade_document(record_id) ON DELETE RESTRICT ON UPDATE CASCADE,
  revision INTEGER NOT NULL CHECK (revision >= 1),
  draft JSONB NOT NULL CHECK (jsonb_typeof(draft) = 'object'),
  step INTEGER NOT NULL CHECK (step BETWEEN 1 AND 5),
  actor_member_id TEXT NOT NULL REFERENCES member_user(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (record_id, revision)
);
COMMIT;
