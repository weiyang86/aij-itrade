import type { MarketingModelContext, MarketingModelResult } from "../marketing-generation/model.port";

/** Root supplies the original fixed-Agent adapter; no execution/provider/usage owner here. */
export const ITRADE_TRADE_ANALYSIS_MODEL = "ITRADE_TRADE_ANALYSIS_MODEL";
export const TRADE_ANALYSIS_AGENT_CODE = "itrade-trade-analysis-v1" as const;
export const TRADE_ANALYSIS_PROMPT_VERSION = "itrade-trade-analysis/v1" as const;
export const TRADE_ANALYSIS_V2_PROMPT_VERSION = "itrade-trade-analysis/v2" as const;
export type AnalysisPromptVersion = typeof TRADE_ANALYSIS_PROMPT_VERSION | typeof TRADE_ANALYSIS_V2_PROMPT_VERSION;
export type AnalysisDocumentType = "contract" | "packing-list" | "invoice" | "customs" | "other";
export type AnalysisModelContext = MarketingModelContext;
export type AnalysisModelResult = MarketingModelResult;
export type AnalysisModelInput = Readonly<{ idempotencyKey: string; input: Readonly<{
  documentType: AnalysisDocumentType; text: string; fieldsJson: string;
}> }>;
export interface TradeAnalysisModelPort {
  submit(context: AnalysisModelContext, input: AnalysisModelInput, version?: AnalysisPromptVersion): Promise<AnalysisModelResult>;
  read(context: AnalysisModelContext, runId: string, version?: AnalysisPromptVersion): Promise<AnalysisModelResult>;
}
