import type { TradeDraft, TradeStep } from "../trade-documents/types";

export const REPORT_TITLE = "人工复核报告 / 未进行AI识别或风险分析";
export const REPORT_FORMAT_VERSION = 1;
export interface TradeReportSnapshot {
  title: typeof REPORT_TITLE;
  format: "json"; formatVersion: 1;
  enterprise: { id: string; name: string; synthetic: boolean };
  source: { recordId: string; sourceRevision: number; sourceMode: "text" | "file";
    versionActorMemberId: string; versionCreatedAt: string; step: TradeStep;
    draft: TradeDraft;
    /** Not a URL or a FileAsset credential. Original endpoint independently authorizes every download. */
    originalFile: { recordId: string; access: "original-document-file-endpoint"; status: "requires-original-file-authorization" } | null };
  createdBy: string; createdAt: string;
}
export interface TradeReportSummary {
  id: string; recordId: string; enterpriseId: string; sourceRevision: number;
  format: "json"; formatVersion: 1; title: typeof REPORT_TITLE; synthetic: boolean;
  createdBy: string; createdAt: string;
}
export interface TradeReportDto extends TradeReportSummary { snapshot: TradeReportSnapshot }
export interface TradeReportsPage { items: TradeReportSummary[]; total: number; page: number; pageSize: number }
