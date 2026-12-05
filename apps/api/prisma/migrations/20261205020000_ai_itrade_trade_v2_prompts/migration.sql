BEGIN;

ALTER TABLE ai_itrade_trade_recognition
  DROP CONSTRAINT ai_itrade_trade_recognition_prompt_version_check,
  ADD CONSTRAINT ai_itrade_trade_recognition_prompt_version_check
    CHECK (prompt_version IN ('itrade-trade-recognition/v1', 'itrade-trade-recognition/v2'));

ALTER TABLE ai_itrade_trade_analysis
  DROP CONSTRAINT ai_itrade_trade_analysis_prompt_version_check,
  ADD CONSTRAINT ai_itrade_trade_analysis_prompt_version_check
    CHECK (prompt_version IN ('itrade-trade-analysis/v1', 'itrade-trade-analysis/v2'));

COMMIT;
