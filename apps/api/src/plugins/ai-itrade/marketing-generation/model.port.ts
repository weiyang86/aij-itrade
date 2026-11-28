/** Types only. The composition root injects the original model-execution owner. */
export const ITRADE_MARKETING_MODEL = "ITRADE_MARKETING_MODEL";
export const MARKETING_PROMPT_VERSION = "itrade-marketing-copy/v1" as const;
export type MarketingModelContext = { projectId: string; workspaceId: string; memberId: string; correlationId?: string };
export type MarketingModelInput = { idempotencyKey: string; input: {
  product: string; markets: string; countries: string; language: string; goal: string;
} };
export type MarketingModelResult = {
  runId: string; status: "queued" | "running" | "succeeded" | "failed";
  text?: string; modelCode?: string; providerCode?: string; traceId?: string;
  promptVersion: string;
  usage?: { promptTokens?: number; completionTokens?: number; costAmountNanos?: string; costCurrency?: string };
  errorCode?: string;
};
export interface MarketingModelPort {
  submit(context: MarketingModelContext, input: MarketingModelInput): Promise<MarketingModelResult>;
  read(context: MarketingModelContext, runId: string): Promise<MarketingModelResult>;
}
