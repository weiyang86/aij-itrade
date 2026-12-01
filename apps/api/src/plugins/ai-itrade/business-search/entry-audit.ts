import type { ITradeEntryAudit } from "../entry-audit";

/** Original ITradePrivateGuard resolves this marker before existing auth guards.
 * Metadata selection only: this never grants access or replaces BusinessAccess. */
export const BUSINESS_SEARCH_ENTRY = "itrade:business-search-entry";
export function businessSearchEntryAudit(input: unknown): ITradeEntryAudit {
  const kind = input && typeof input === "object" && "kind" in input && input.kind === "trade-document" ? "trade-document" : "marketing-task";
  return { kind, action: "view", event: `${kind}.list` };
}
