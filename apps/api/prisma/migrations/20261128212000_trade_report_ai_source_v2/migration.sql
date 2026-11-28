-- B8 additive version range only. Existing report rows and immutability/source constraints stay intact.
BEGIN;
ALTER TABLE public.ai_itrade_trade_document_report
  DROP CONSTRAINT ai_itrade_trade_document_report_format_version_check;
ALTER TABLE public.ai_itrade_trade_document_report
  ADD CONSTRAINT ai_itrade_trade_document_report_format_version_check CHECK(format_version IN (1,2));
COMMIT;
