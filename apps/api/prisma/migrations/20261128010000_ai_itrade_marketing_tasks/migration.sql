-- B6 root-reviewed additive details only. Ownership remains ITradeScopedRecord.
-- CHECK constraints protect revisions, steps and JSON shape; existing rows are untouched.
BEGIN;
CREATE TABLE ai_itrade_marketing_task (
  record_id TEXT PRIMARY KEY REFERENCES ai_itrade_scoped_record(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  revision INTEGER NOT NULL CHECK (revision >= 1),
  draft JSONB NOT NULL CHECK (jsonb_typeof(draft) = 'object'),
  step INTEGER NOT NULL CHECK (step BETWEEN 1 AND 4),
  updated_by TEXT NOT NULL REFERENCES member_user(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE ai_itrade_marketing_task_version (
  record_id TEXT NOT NULL REFERENCES ai_itrade_marketing_task(record_id) ON DELETE RESTRICT ON UPDATE CASCADE,
  revision INTEGER NOT NULL CHECK (revision >= 1),
  draft JSONB NOT NULL CHECK (jsonb_typeof(draft) = 'object'),
  step INTEGER NOT NULL CHECK (step BETWEEN 1 AND 4),
  actor_member_id TEXT NOT NULL REFERENCES member_user(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (record_id, revision)
);
COMMIT;
