import type { ManualTradeDraft, SavedTradeDocument, TradeDocumentsApi, TradeFileDownload } from "./documents-types";
import type { TradeStep } from "./types";

export const REPORT_TITLE = "人工复核报告 / 未进行AI识别或风险分析";
export type TradeReportSummary = {
  id: string; recordId: string; enterpriseId: string; sourceRevision: number;
  format: "json"; formatVersion: 1; title: string; synthetic: boolean; createdBy: string; createdAt: string;
};
export type TradeReport = TradeReportSummary & { snapshot: {
  title: string; format: "json"; formatVersion: 1;
  enterprise: { id: string; name: string; synthetic: boolean };
  source: { recordId: string; sourceRevision: number; sourceMode: "text" | "file";
    versionActorMemberId: string; versionCreatedAt: string; step: TradeStep; draft: ManualTradeDraft;
    originalFile: { recordId: string; access: "original-document-file-endpoint"; status: "requires-original-file-authorization" } | null };
  createdBy: string; createdAt: string;
} };
export type TradeReportsPage = { items: TradeReportSummary[]; total: number; page: number; pageSize: number };
/** Host uses the existing SDK and the SAME SideEffectFence as its business boundary. */
export interface TradeReportsApi {
  create(recordId: string, input: { enterpriseId: string; sourceRevision: number }): Promise<TradeReport>;
  list(enterpriseId: string, recordId: string, page: number, pageSize: number): Promise<TradeReportsPage>;
  read(enterpriseId: string, recordId: string, reportId: string): Promise<TradeReport>;
  export(enterpriseId: string, recordId: string, reportId: string): Promise<TradeFileDownload>;
}
export type TradeReportsPort = { api: TradeReportsApi; onExport?: (file: TradeFileDownload) => void };
export interface TradeReportsPanelProps extends TradeReportsPort {
  document: Pick<SavedTradeDocument, "id" | "enterpriseId">;
  documentsApi: Pick<TradeDocumentsApi, "versions">;
  permissions: { view: boolean; operate: boolean; export: boolean };
  sessionKey: string;
}
