-- B7 reviewed immutable manual-review report snapshots; original record/file/audit ownership retained.
BEGIN;
CREATE TABLE ai_itrade_trade_document_report (
  id TEXT PRIMARY KEY,
  record_id TEXT NOT NULL,
  source_revision INTEGER NOT NULL CHECK (source_revision >= 1),
  format_version INTEGER NOT NULL CHECK (format_version = 1),
  format TEXT NOT NULL CHECK (format = 'json'),
  snapshot JSONB NOT NULL CHECK (jsonb_typeof(snapshot) = 'object'),
  created_by TEXT NOT NULL REFERENCES member_user(id) ON DELETE RESTRICT ON UPDATE CASCADE,
  created_at TIMESTAMPTZ NOT NULL,
  FOREIGN KEY (record_id, source_revision)
    REFERENCES ai_itrade_trade_document_version(record_id, revision)
    ON DELETE RESTRICT ON UPDATE RESTRICT,
  CONSTRAINT ai_itrade_trade_report_source_key UNIQUE (record_id, source_revision, format_version)
);
CREATE INDEX ai_itrade_trade_document_report_history_idx
  ON ai_itrade_trade_document_report(record_id, created_at DESC, id ASC);
CREATE FUNCTION ai_itrade_trade_document_report_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Trade document reports are immutable' USING ERRCODE = '23514';
END;
$$;
CREATE TRIGGER ai_itrade_trade_document_report_immutable
  BEFORE UPDATE OR DELETE OR TRUNCATE ON ai_itrade_trade_document_report
  FOR EACH STATEMENT EXECUTE FUNCTION ai_itrade_trade_document_report_immutable();
COMMIT;
