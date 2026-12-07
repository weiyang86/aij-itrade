import type { OverviewMetadata, OverviewItem } from "../business-overview/types";
import type { ExtensionItem } from "../business-overview-extension/types";

export type SummaryDocument = {
  record: OverviewItem;
  state: "analyzed" | "needs-analysis" | "in-progress" | "history-not-loaded";
  analysisId: string | null;
  checks: { id: string; kind: "data-gap" | "logistics-check"; title: string }[];
};
/** Counts describe ONLY these loaded parent records, never the entire enterprise. */
export type OperatingSummary = OverviewMetadata & {
  readAt: string;
  limit: 20;
  documents: { total: number; loaded: number; items: SummaryDocument[] };
  leads: { total: number; loaded: number; items: ExtensionItem[] };
};
