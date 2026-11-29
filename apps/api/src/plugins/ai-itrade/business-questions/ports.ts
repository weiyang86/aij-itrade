import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessScope } from "../business-access/types";
import type { MarketingModelContext, MarketingModelResult } from "../marketing-generation/model.port";
import type { QuestionId, QuestionSnapshot } from "./types";

export { ITRADE_BUSINESS_ACCESS } from "../marketing-tasks/business-access.port";
export type { BusinessScope } from "../business-access/types";
export type QuestionEvent = "create" | "list" | "read" | "export" | "refresh" | "settle";
/** Structural extension only; original Gate owns all identity, grants, locks and auditing. */
export type QuestionSelection = {
  enterpriseId: string; kind: "business-question"; event: `business-question.${QuestionEvent}`;
  recordId?: string; create?: boolean;
};
export interface QuestionBusinessAccessPort {
  run<T>(request: ClientRequest, action: "view" | "operate" | "export", selection: QuestionSelection,
    operation: (scope: BusinessScope) => Promise<T>): Promise<T>;
}
export const ITRADE_QUESTION_SNAPSHOT = "ITRADE_QUESTION_SNAPSHOT";
export interface QuestionSnapshotPort {
  read(scope: BusinessScope, questionId: QuestionId): Promise<QuestionSnapshot>;
  assert(scope: BusinessScope, snapshot: QuestionSnapshot): Promise<void>;
}
export const ITRADE_BUSINESS_QUESTION_MODEL = "ITRADE_BUSINESS_QUESTION_MODEL";
export const QUESTION_AGENT_CODE = "itrade-business-questions-v1" as const;
export const QUESTION_PROMPT_VERSION = "itrade-business-questions/v1" as const;
export type QuestionModelInput = Readonly<{ idempotencyKey: string; input: Readonly<{
  questionId: QuestionId; questionText: string; snapshotJson: string;
}> }>;
/** Unknown is an original AI owner outcome, never a second business execution ledger. */
export type QuestionModelResult = Omit<MarketingModelResult, "status"> & {
  status: MarketingModelResult["status"] | "unknown"; outcomeUncertain?: boolean;
};
export interface QuestionModelPort {
  submit(context: MarketingModelContext, input: QuestionModelInput): Promise<QuestionModelResult>;
  read(context: MarketingModelContext, runId: string): Promise<QuestionModelResult>;
}
