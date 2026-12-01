import type { BusinessScope } from "../marketing-tasks/business-access.port";
import type { MarketingModelContext } from "../marketing-generation/model.port";
import type { ClientClaims } from "../../../client-auth/client-auth.security";
import type { MarketingPlanSourcePage, ResolvedPlanSource, SourceSelector } from "./types";

export const ITRADE_MARKETING_PLAN_SOURCES = "ITRADE_MARKETING_PLAN_SOURCES";
export const ITRADE_MARKETING_PLAN_MODEL = "ITRADE_MARKETING_PLAN_MODEL";
export type PlanSourceContext = BusinessScope & { claims: ClientClaims; correlationId?: string };
/** Root calls the original private/shared source owners with the real actor and this same tx.
 * A marketing assignment is never source authorization. No index dependency. */
export interface MarketingPlanSourcePort {
  read(scope: PlanSourceContext, selector: SourceSelector): Promise<ResolvedPlanSource>;
  list(scope: PlanSourceContext, page: number, pageSize: number): Promise<MarketingPlanSourcePage>;
  /** Current original RBAC grants in scope.tx; no role-name inference. */
  capabilities(scope: BusinessScope): Promise<{ canOperate: boolean; canExport: boolean; canExecute: boolean }>;
}
export type MarketingPlanModelInput = Readonly<{ idempotencyKey: string; input: Readonly<{
  taskJson: string; sourcesJson: string;
}> }>;
export type MarketingPlanModelResult = Readonly<{
  runId: string; traceId?: string; status: "queued" | "running" | "succeeded" | "failed";
  promptVersion: string; text?: string; errorCode?: string;
}>;
/** Root uses the original fixed agent and its <=1500 output token configuration.
 * submit MUST reuse the original owner idempotency record, including an unknown outcome.
 * read NEVER submits: it reads/refreshes the original Run, retaining its unknown state. */
export interface MarketingPlanModelPort {
  submit(context: MarketingModelContext, input: MarketingPlanModelInput): Promise<MarketingPlanModelResult>;
  read(context: MarketingModelContext, runId: string, input: MarketingPlanModelInput): Promise<MarketingPlanModelResult>;
}
