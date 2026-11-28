import type { BusinessScope } from "../marketing-tasks/business-access.port";
import type { TradeDocumentDto, TradeDraft, TradeStep } from "../trade-documents/types";

export const ITRADE_TRADE_DOCUMENT_WRITER = "ITRADE_TRADE_DOCUMENT_WRITER";
/** Original TradeDocuments owner only. Must use this exact scope.tx, never nest access.run(). */
export interface TradeDocumentWriter {
  appendReviewedVersion(scope: BusinessScope, id: string, input: {
    expectedRevision: number; draft: TradeDraft; step: TradeStep;
  }): Promise<TradeDocumentDto>;
}
