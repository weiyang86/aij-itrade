import type { ClientClaims, ClientRequest } from "../../../client-auth/client-auth.security";
import type { KnowledgePage, TradeNewsCategory, TradeNewsExport, TradeNewsOriginal, TradeNewsQuestion, TradeNewsSource, TradeNewsSummary } from "./types";

export const ITRADE_TRADE_NEWS_OWNER = "ITRADE_TRADE_NEWS_OWNER";
export type TradeNewsOwnerContext = Readonly<{
  request: ClientRequest; claims: ClientClaims; enterpriseId: string; visibility: "own"; correlationId?: string;
}>;
export type TradeNewsPageInput = Readonly<{ page: number; pageSize: number }>;
export type TradeNewsSubmit = Readonly<{ sourceDocumentId: string; sourceRevision: number; question: string; idempotencyKey: string }>;
/** REQUIRED root adapter, never an allow-all or in-memory provider.
 * Each operation internally enters ORIGINAL BusinessAccess and knowledge permissions,
 * resolves live session/member/project/enterprise/workspace, filters author and registry,
 * and rechecks ALL source versions, active state and original seven-day retention.
 * submit selects ONE saved original version (not a full-library search), preserves original
 * idempotency (different source/version/text =>409), and uses original three-phase runtime:
 * authorize/prepare -> model OUTSIDE Gate transaction -> reauthorize/bind/settle.
 * GETs cannot submit a new model run. Source and export also reauthorize; export requires
 * original export permission. Registry metadata is server-owned, not supplied by clients.
 * Original owner alone owns body/version/question/answer/run/cost/audit/cleanup.
 */
export interface TradeNewsOwner {
  listSources(context: TradeNewsOwnerContext, input: TradeNewsPageInput & { category?: TradeNewsCategory }): Promise<KnowledgePage<TradeNewsSource>>;
  submit(context: TradeNewsOwnerContext, input: TradeNewsSubmit): Promise<TradeNewsQuestion>;
  listQuestions(context: TradeNewsOwnerContext, input: TradeNewsPageInput): Promise<KnowledgePage<TradeNewsSummary>>;
  readQuestion(context: TradeNewsOwnerContext, id: string): Promise<TradeNewsQuestion>;
  source(context: TradeNewsOwnerContext, id: string): Promise<TradeNewsOriginal>;
  exportQuestion(context: TradeNewsOwnerContext, id: string): Promise<TradeNewsExport>;
}
