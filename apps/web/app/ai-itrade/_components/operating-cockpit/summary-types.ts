import type { CalendarSnapshot } from "../regional-workspace/model";
import type { OverviewDays, OverviewRange, OverviewRecord } from "../business-overview/types";
import type { ExtensionRecord } from "../business-overview-extension/types";

export type SummaryDocument = {
  record: OverviewRecord; state: "analyzed" | "needs-analysis" | "in-progress" | "history-not-loaded";
  analysisId: string | null; checks: { id: string; kind: "data-gap" | "logistics-check"; title: string }[];
};
export type OperatingSummary = OverviewRange & {
  readAt: string; limit: 20;
  documents: { total: number; loaded: number; items: SummaryDocument[] };
  leads: { total: number; loaded: number; items: ExtensionRecord[] };
};
export interface OperatingSummaryApi {
  readCalendar?(query: { enterpriseId: string; signal?: AbortSignal }): Promise<CalendarSnapshot>;
  read(query: { enterpriseId: string; days: OverviewDays; signal?: AbortSignal }): Promise<OperatingSummary>;
}
