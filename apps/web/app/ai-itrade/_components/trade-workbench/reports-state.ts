import type { SavedTradeVersion, TradeDocumentsApi, TradeFileDownload } from "./documents-types";
import { AI_REPORT_TITLE, ANALYSIS_REPORT_TITLE, REPORT_TITLE, type TradeReport, type TradeReportsApi, type TradeReportsPage, type TradeReportSummary } from "./reports-types";
import { validateAnalysisReport, validateRecognition } from "./reports-source";
import { cloneReview, validateAnalysisDetail } from "./trade-analysis/source";
import { findSavedAnalysis, savedAnalysisMessage, type SavedAnalysisIssue } from "./trade-analysis/saved-result";
import { sameTradeDraft } from "./model";
import type { AnalysisDetail, AnalysisSelection, TradeAnalysisApi } from "./trade-analysis/types";

export type ReportsState = {
  versions: SavedTradeVersion[]; sourceRevision: number | null; page: TradeReportsPage; active: TradeReport | null;
  analysis?: AnalysisDetail | null; analysisIssue?: SavedAnalysisIssue | null;
  busy: "load" | "list" | "read" | "save" | "export" | null; error: string; notice: string;
};
const empty = (): ReportsState => ({ versions: [], sourceRevision: null,
  page: { items: [], total: 0, page: 1, pageSize: 20 }, active: null, analysis: null, analysisIssue: null, busy: null, error: "", notice: "" });
const info = (error: unknown): { status?: number; code?: string } => error && typeof error === "object" ? error : {};
function message(error: unknown) {
  if (error instanceof Error && error.message.startsWith("ANALYSIS_")) {
    const issue = error.message.slice(9).toLowerCase() as SavedAnalysisIssue;
    if (issue in savedAnalysisMessage) return savedAnalysisMessage[issue];
  }
  const { status } = info(error);
  if (status === 401) return "登录已失效，请重新登录后读取系统报告历史。";
  if (status === 403) return "当前企业、文档或报告操作权限已失效，请刷新授权。";
  if (status === 404) return "选定源版本或报告当前不可用，请刷新后重试。";
  if (status === 400) return "版本选择未通过校验，请选择已保存版本。";
  if (status === 409) return "分析保存版本发生冲突，请重新读取后比较；本页输入仍保留。";
  return "请求失败，尚未确认本次操作成功。已选版本仍保留，可重试。";
}

/** No browser storage and no generated report. Server responses are the only saved truth. */
export class TradeReportsSession {
  private state = empty();
  private generation = 0;
  private listeners = new Set<() => void>();
  constructor(private readonly api: TradeReportsApi, private readonly documents: Pick<TradeDocumentsApi, "versions">,
    private readonly enterpriseId: string, private readonly recordId: string,
    private readonly onExport?: (file: TradeFileDownload) => void,
    private readonly analyses?: Pick<TradeAnalysisApi, "list" | "detail" | "review">,
    private readonly context?: { revision?: number; selection?: AnalysisSelection }) {}
  snapshot = () => this.state;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  invalidate = () => { this.generation++; this.patch({ busy: null }); };
  private patch(patch: Partial<ReportsState>) { this.state = { ...this.state, ...patch }; this.listeners.forEach(listener => listener()); }
  private scoped(report: TradeReportSummary) {
    if (report.enterpriseId !== this.enterpriseId || report.recordId !== this.recordId || report.format !== "json"
      || !Number.isSafeInteger(report.sourceRevision) || report.sourceRevision < 1 || report.sourceRevision > 2_147_483_647
      || ![1, 2, 3].includes(report.formatVersion) || report.title !== ({ 1: REPORT_TITLE, 2: AI_REPORT_TITLE, 3: ANALYSIS_REPORT_TITLE })[report.formatVersion]
      || ((report.analysisId !== undefined || report.analysisRevision !== undefined) && (report.formatVersion !== 3
        || !/^[A-Za-z0-9_-]{1,128}$/.test(report.analysisId ?? "") || !Number.isSafeInteger(report.analysisRevision) || report.analysisRevision! < 1))) throw new Error("Unexpected report scope");
  }
  private detail(report: TradeReport, expectedId?: string) {
    this.scoped(report);
    if ((expectedId && report.id !== expectedId) || report.snapshot.enterprise.id !== this.enterpriseId
      || report.snapshot.source.recordId !== this.recordId || report.snapshot.source.sourceRevision !== report.sourceRevision
      || report.snapshot.format !== report.format || report.snapshot.formatVersion !== report.formatVersion
      || report.snapshot.title !== report.title || report.snapshot.createdBy !== report.createdBy || report.snapshot.createdAt !== report.createdAt) throw new Error("Unexpected report detail");
    if (report.snapshot.formatVersion === 3) validateAnalysisReport(report, this.enterpriseId, this.recordId, report.snapshot.analysis.id, report.snapshot.analysis.review.revision);
    else {
      if (report.snapshot.formatVersion === 2) validateRecognition(report.snapshot.recognition, report.sourceRevision);
      else if (report.snapshot.recognition !== undefined) throw new Error("Unexpected report source");
      if (report.snapshot.analysis !== undefined) throw new Error("Unexpected analysis report source");
    }
    return report;
  }
  private page(page: TradeReportsPage) { page.items.forEach(report => this.scoped(report)); return page; }
  private async run<T>(busy: NonNullable<ReportsState["busy"]>, operation: (current: () => boolean) => Promise<T>, success: (value: T) => void, keepNotice = false) {
    if (this.state.busy) return false;
    const generation = ++this.generation;
    this.patch({ busy, error: "", ...(keepNotice ? {} : { notice: "" }) });
    try {
      const result = await operation(() => generation === this.generation);
      if (generation !== this.generation) return false;
      success(result); return true;
    } catch (error) {
      if (generation !== this.generation) return false;
      if (info(error).status === 401) this.patch(empty());
      if (info(error).code === "UI_RESPONSE_STALE") this.patch({ notice: "本次下载因会话重新核验而取消，已选版本仍保留，请重试。" });
      else this.patch({ error: busy === "list" && keepNotice && ![401, 403].includes(info(error).status ?? 0)
        ? "报告已保存，报告历史刷新失败。请重试读取历史。" : message(error) });
      return false;
    } finally { if (generation === this.generation) this.patch({ busy: null }); }
  }
  load = () => this.run("load", async current => {
    const [versions, page] = await Promise.all([this.documents.versions(this.enterpriseId, this.recordId), this.api.list(this.enterpriseId, this.recordId, 1, 20)]);
    if (!current()) throw Object.assign(new Error("UI_RESPONSE_STALE"), { code: "UI_RESPONSE_STALE" });
    this.page(page);
    const preferred = this.context?.selection?.sourceRevision ?? this.context?.revision;
    const sourceRevision = versions.some(version => version.revision === this.state.sourceRevision) ? this.state.sourceRevision
      : preferred ?? versions[0]?.revision ?? null;
    const selected = versions.find(version => version.revision === sourceRevision);
    const result = this.analyses && selected ? await findSavedAnalysis(this.analyses, this.enterpriseId, this.recordId, selected, current, this.selection(sourceRevision)) : null;
    if (!current()) throw Object.assign(new Error("UI_RESPONSE_STALE"), { code: "UI_RESPONSE_STALE" });
    const report = !this.context && !this.analyses ? page.items[0] : page.items.find(item => item.sourceRevision === sourceRevision
      && (!result?.detail || item.analysisId === result.detail.analysis.id && item.analysisRevision === result.detail.review?.revision));
    const active = report ? this.detail(await this.api.read(this.enterpriseId, this.recordId, report.id), report.id) : null;
    if (active && selected && (this.context || this.analyses) && !sameTradeDraft(active.snapshot.source.draft, selected.draft)) throw new Error("ANALYSIS_SOURCE");
    return { versions, page, active, sourceRevision, analysis: result?.detail ?? null,
      analysisIssue: result?.issue ?? (!selected && preferred !== undefined ? "source" : null) };
  }, value => this.patch(value));
  private selection(revision: number | null) {
    return this.context?.selection?.sourceRevision === revision ? this.context.selection : undefined;
  }
  select = (sourceRevision: number) => {
    if (!this.state.busy && this.state.versions.some(version => version.revision === sourceRevision)) {
      this.patch({ sourceRevision, active: null, analysis: null, analysisIssue: null, error: "", notice: "" });
      if (this.analyses) void this.load();
    }
  };
  history = (page = 1, keepNotice = false) => this.run("list", async () => this.page(await this.api.list(this.enterpriseId, this.recordId, page, 20)), value => this.patch({ page: value }), keepNotice);
  open = (reportId: string) => this.run("read", async () => this.detail(await this.api.read(this.enterpriseId, this.recordId, reportId), reportId), active => this.patch({ active }));
  save = async () => {
    const revision = this.state.sourceRevision;
    if (revision === null) return;
    const saved = await this.run("save", async current => {
      const assertCurrent = () => { if (!current()) throw Object.assign(new Error("UI_RESPONSE_STALE"), { code: "UI_RESPONSE_STALE" }); };
      let analysisSelection: { analysisId: string; analysisRevision: number } | undefined;
      const source = this.state.versions.find(item => item.revision === revision);
      if (!source) throw new Error("ANALYSIS_SOURCE");
      if (this.analyses) {
        const result = await findSavedAnalysis(this.analyses, this.enterpriseId, this.recordId, source, current, this.selection(revision));
        let analysis = result.detail;
        if (!analysis?.suggestion) throw new Error(`ANALYSIS_${(result.issue ?? "missing").toUpperCase()}`);
        const selected = analysis.analysis;
        if (!analysis.review) {
          analysis = validateAnalysisDetail(await this.analyses.review(this.recordId, selected.id,
            { enterpriseId: this.enterpriseId, expectedReviewRevision: selected.reviewRevision, review: cloneReview(analysis.suggestion) }), this.enterpriseId, this.recordId, selected.id);
          if (analysis.review?.revision !== selected.reviewRevision + 1 || analysis.analysis.runId !== selected.runId
            || analysis.analysis.promptVersion !== selected.promptVersion) throw new Error("ANALYSIS_SOURCE");
        }
        assertCurrent();
        if (!analysis.review || analysis.source.revision !== revision || !sameTradeDraft(analysis.source.draft, source.draft)) throw new Error("ANALYSIS_SOURCE");
        analysisSelection = { analysisId: selected.id, analysisRevision: analysis.review.revision };
        this.patch({ analysis, analysisIssue: null });
      }
      assertCurrent();
      const report = this.detail(await this.api.create(this.recordId, { enterpriseId: this.enterpriseId, sourceRevision: revision, ...analysisSelection }));
      if (analysisSelection) validateAnalysisReport(report, this.enterpriseId, this.recordId, analysisSelection.analysisId, analysisSelection.analysisRevision);
      if (report.sourceRevision !== revision || !sameTradeDraft(report.snapshot.source.draft, source.draft)) throw new Error("Unexpected source revision");
      return report;
    }, active => this.patch({ active, notice: active.formatVersion === 3 ? "报告已保存，可预览或下载 Word；分析内容仍待核实。" : "人工复核报告已由系统保存；相同源版本会复用同一报告。" }));
    if (saved) await this.history(1, true);
  };
  download = () => {
    const active = this.state.active;
    if (!active || !this.onExport) return Promise.resolve(false);
    return this.run("export", () => this.api.export(this.enterpriseId, this.recordId, active.id), file => {
      // Called only after generation check; host additionally consumes its one-use SideEffectFence receipt.
      this.onExport!(file); this.patch({ notice: "选定人工复核报告 JSON 已取回。" });
    });
  };
  wordAvailable = () => !!this.api.word;
  downloadWord = () => {
    const active = this.state.active;
    if (!active || !this.onExport || !this.api.word) return Promise.resolve(false);
    return this.run("export", () => this.api.word!(this.enterpriseId, this.recordId, active.id), file => {
      this.onExport!(file); this.patch({ notice: "Word 报告已下载。" });
    });
  };
}
