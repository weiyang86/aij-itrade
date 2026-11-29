-- B9 additive original Report-owner analysis snapshots; no existing snapshot is rewritten.
BEGIN;
ALTER TABLE public.ai_itrade_trade_document_report ADD COLUMN analysis_id TEXT NULL;
ALTER TABLE public.ai_itrade_trade_document_report ADD COLUMN analysis_revision INTEGER NULL;
ALTER TABLE public.ai_itrade_trade_document_report DROP CONSTRAINT ai_itrade_trade_document_report_format_version_check;
ALTER TABLE public.ai_itrade_trade_document_report ADD CONSTRAINT ai_itrade_trade_document_report_format_version_check CHECK(format_version IN (1,2,3));
ALTER TABLE public.ai_itrade_trade_document_report ADD CONSTRAINT ai_itrade_trade_report_analysis_binding_check CHECK(
  (format_version IN (1,2) AND analysis_id IS NULL AND analysis_revision IS NULL)
  OR (format_version=3 AND analysis_id IS NOT NULL AND analysis_revision BETWEEN 1 AND 2147483646));
ALTER TABLE public.ai_itrade_trade_document_report ADD CONSTRAINT ai_itrade_trade_report_analysis_review_fkey
  FOREIGN KEY(analysis_id,analysis_revision) REFERENCES public.ai_itrade_trade_analysis_review(analysis_id,revision) ON DELETE RESTRICT ON UPDATE RESTRICT;
ALTER TABLE public.ai_itrade_trade_document_report DROP CONSTRAINT ai_itrade_trade_report_source_key;
CREATE UNIQUE INDEX ai_itrade_trade_report_legacy_source_key ON public.ai_itrade_trade_document_report(record_id,source_revision,format_version) WHERE format_version IN (1,2);
CREATE UNIQUE INDEX ai_itrade_trade_report_analysis_source_key ON public.ai_itrade_trade_document_report(record_id,source_revision,analysis_id,analysis_revision) WHERE format_version=3;
CREATE FUNCTION public.ai_itrade_trade_report_analysis_binding() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.format_version=3 THEN
    IF NOT EXISTS (SELECT 1 FROM public.ai_itrade_trade_analysis a
      JOIN public.ai_itrade_trade_analysis_review v ON v.analysis_id=a.id
      WHERE a.id=NEW.analysis_id AND v.revision=NEW.analysis_revision AND a.record_id=NEW.record_id
        AND a.source_revision=NEW.source_revision AND a.review_revision>=NEW.analysis_revision)
      OR NEW.snapshot->>'formatVersion' IS DISTINCT FROM '3'
      OR NEW.snapshot #>> '{analysis,id}' IS DISTINCT FROM NEW.analysis_id
      OR NEW.snapshot #>> '{analysis,review,revision}' IS DISTINCT FROM NEW.analysis_revision::text
    THEN RAISE EXCEPTION 'Analysis report must bind its saved source and confirmed version'; END IF;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER ai_itrade_trade_report_analysis_binding BEFORE INSERT ON public.ai_itrade_trade_document_report
  FOR EACH ROW EXECUTE FUNCTION public.ai_itrade_trade_report_analysis_binding();
COMMIT;
