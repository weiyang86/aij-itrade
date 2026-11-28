import type { MarketingModelContext, MarketingModelResult } from "../marketing-generation/model.port";

/** The composition root supplies the original AiCenter bridge; no provider/queue/usage owner here. */
export const ITRADE_TRADE_MODEL = "ITRADE_TRADE_MODEL";
export const TRADE_RECOGNITION_PROMPT_VERSION = "itrade-trade-recognition/v1" as const;
export type RecognitionDocumentType = "contract" | "invoice" | "packing-list";
export type TradeModelContext = MarketingModelContext;
export type TradeModelResult = MarketingModelResult;
export type TradeModelInput = { idempotencyKey: string; input: { documentType: RecognitionDocumentType; text: string } };
export interface TradeModelPort {
  submit(context: TradeModelContext, input: TradeModelInput): Promise<TradeModelResult>;
  read(context: TradeModelContext, runId: string): Promise<TradeModelResult>;
}
