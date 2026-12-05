import { sameTradeDraft } from "../model";
import type { TradeDraft } from "../types";
import { validateAnalysisDetail, validateAnalysisSummary } from "./source";
import type { AnalysisDetail, AnalysisSelection, AnalysisSummary, TradeAnalysisApi } from "./types";

export const SAVED_ANALYSIS_PAGE_LIMIT = 5;
export const SAVED_ANALYSIS_DETAIL_LIMIT = 20;
export type SavedAnalysisIssue = "missing" | "pending" | "failed" | "invalid" | "source" | "limit";
export const savedAnalysisMessage: Record<SavedAnalysisIssue, string> = {
  missing: "此版本还没有分析结果。请到经营分析开始分析，再回来保存报告。",
  pending: "原分析还没有可保存的结果。请到经营分析继续读取原请求，无需重新付费分析。",
  failed: "原分析失败或结果尚未确认。请到经营分析核查原请求；保存报告不会重新发起分析。",
  invalid: "已有分析尚无有效内容，无法保存报告。请到经营分析核对原结果与引用。",
  source: "分析与选定文档版本的内容不一致。请回经营分析选择相同来源，当前不会借用其他版本的结果。",
  limit: "本次查找已达上限，尚未找到可保存结果。请在分析历史中打开所需结果，再回来保存报告。",
};
type Result = { detail: AnalysisDetail | null; latest: AnalysisSummary | null; issue: SavedAnalysisIssue | null };
const stale = () => Object.assign(new Error("UI_RESPONSE_STALE"), { code: "UI_RESPONSE_STALE" });

/** Read saved results only. Bounded history search never refreshes a run, confirms a review, or submits a model request. */
export async function findSavedAnalysis(api: Pick<TradeAnalysisApi, "list" | "detail">, enterpriseId: string, recordId: string,
  source: { revision: number; draft: TradeDraft }, current: () => boolean, selection?: AnalysisSelection): Promise<Result> {
  const assertCurrent = () => { if (!current()) throw stale(); };
  let latest: AnalysisSummary | null = null, issue: SavedAnalysisIssue = "missing", reads = 0;
  const inspect = async (id: string) => {
    const raw = await api.detail(enterpriseId, recordId, id);
    assertCurrent();
    // Scope errors are fatal, never candidates to silently skip in favor of another record.
    const row = validateAnalysisSummary(raw?.analysis, enterpriseId, recordId);
    if (row.id !== id) throw new Error("Unexpected analysis selection");
    if (row.sourceRevision !== source.revision || raw.source?.revision !== source.revision) throw new Error("ANALYSIS_SOURCE");
    latest ??= row;
    let detail: AnalysisDetail;
    try { detail = validateAnalysisDetail(raw, enterpriseId, recordId, id); }
    catch { issue = "invalid"; return null; }
    if (!sameTradeDraft(detail.source.draft, source.draft)) throw new Error("ANALYSIS_SOURCE");
    if (row.status === "succeeded" && !row.parseErrorCode && detail.suggestion) return detail;
    issue = row.parseErrorCode || row.status === "succeeded" ? "invalid"
      : row.status === "failed" || row.status === "unknown" ? "failed" : "pending";
    return null;
  };
  if (selection) {
    if (selection.enterpriseId !== enterpriseId || selection.recordId !== recordId || selection.sourceRevision !== source.revision) throw new Error("ANALYSIS_SOURCE");
    const detail = await inspect(selection.analysisId);
    return { detail, latest, issue: detail ? null : issue };
  }
  const seen = new Set<string>();
  for (let page = 1; page <= SAVED_ANALYSIS_PAGE_LIMIT; page++) {
    const history = await api.list(enterpriseId, recordId, page, 20);
    assertCurrent();
    if (!history || history.page !== page || history.pageSize !== 20 || !Number.isSafeInteger(history.total) || history.total < 0
      || !Array.isArray(history.items) || history.items.length > 20 || history.items.length > history.total) throw new Error("Unexpected analysis history");
    for (const item of history.items) {
      validateAnalysisSummary(item, enterpriseId, recordId);
      if (seen.has(item.id)) throw new Error("Repeated analysis history");
      seen.add(item.id);
      if (item.sourceRevision !== source.revision) continue;
      latest ??= item;
      if (issue === "missing") issue = item.parseErrorCode ? "invalid" : item.status === "failed" || item.status === "unknown" ? "failed" : "pending";
      if (item.status !== "succeeded" || item.parseErrorCode) continue;
      if (reads++ >= SAVED_ANALYSIS_DETAIL_LIMIT) return { detail: null, latest, issue: "limit" };
      const detail = await inspect(item.id);
      if (detail) return { detail, latest, issue: null };
    }
    if (page * 20 >= history.total || !history.items.length) return { detail: null, latest, issue };
  }
  return { detail: null, latest, issue: "limit" };
}
