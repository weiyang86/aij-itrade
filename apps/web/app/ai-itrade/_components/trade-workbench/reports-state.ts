import type { SavedTradeVersion, TradeDocumentsApi, TradeFileDownload } from "./documents-types";
import { AI_REPORT_TITLE, ANALYSIS_REPORT_TITLE, REPORT_TITLE, type TradeReport, type TradeReportsApi, type TradeReportsPage, type TradeReportSummary } from "./reports-types";
import { validateAnalysisReport, validateRecognition } from "./reports-source";

export type ReportsState = {
  versions: SavedTradeVersion[]; sourceRevision: number | null; page: TradeReportsPage; active: TradeReport | null;
  busy: "load" | "list" | "read" | "save" | "export" | null; error: string; notice: string;
};
const empty = (): ReportsState => ({ versions: [], sourceRevision: null,
  page: { items: [], total: 0, page: 1, pageSize: 20 }, active: null, busy: null, error: "", notice: "" });
const info = (error: unknown): { status?: number; code?: string } => error && typeof error === "object" ? error : {};
function message(error: unknown) {
  const { status } = info(error);
  if (status === 401) return "登录已失效，请重新登录后读取服务端报告历史。";
  if (status === 403) return "当前企业、文档或报告操作权限已失效，请刷新授权。";
  if (status === 404) return "选定源版本或报告当前不可用，请刷新后重试。";
  if (status === 400) return "版本选择未通过校验，请选择服务端已保存版本。";
  return "请求失败，尚未确认本次操作成功。已选版本仍保留，可重试。";
}

/** No browser storage and no generated report. Server responses are the only saved truth. */
export class TradeReportsSession {
  private state = empty();
  private generation = 0;
  private listeners = new Set<() => void>();
  constructor(private readonly api: TradeReportsApi, private readonly documents: Pick<TradeDocumentsApi, "versions">,
    private readonly enterpriseId: string, private readonly recordId: string,
    private readonly onExport?: (file: TradeFileDownload) => void) {}
  snapshot = () => this.state;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  invalidate = () => { this.generation++; this.state = { ...this.state, busy: null }; };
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
  private async run<T>(busy: NonNullable<ReportsState["busy"]>, operation: () => Promise<T>, success: (value: T) => void, keepNotice = false) {
    if (this.state.busy) return false;
    const generation = ++this.generation;
    this.patch({ busy, error: "", ...(keepNotice ? {} : { notice: "" }) });
    try {
      const result = await operation();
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
  load = () => this.run("load", async () => {
    const [versions, page] = await Promise.all([this.documents.versions(this.enterpriseId, this.recordId), this.api.list(this.enterpriseId, this.recordId, 1, 20)]);
    return { versions, page: this.page(page) };
  }, ({ versions, page }) => this.patch({ versions, page,
    sourceRevision: versions.some(version => version.revision === this.state.sourceRevision) ? this.state.sourceRevision : versions[0]?.revision ?? null }));
  select = (sourceRevision: number) => {
    if (!this.state.busy && this.state.versions.some(version => version.revision === sourceRevision)) this.patch({ sourceRevision, error: "", notice: "" });
  };
  history = (page = 1, keepNotice = false) => this.run("list", async () => this.page(await this.api.list(this.enterpriseId, this.recordId, page, 20)), value => this.patch({ page: value }), keepNotice);
  open = (reportId: string) => this.run("read", async () => this.detail(await this.api.read(this.enterpriseId, this.recordId, reportId), reportId), active => this.patch({ active }));
  save = async () => {
    const revision = this.state.sourceRevision;
    if (revision === null) return;
    const saved = await this.run("save", async () => {
      const report = this.detail(await this.api.create(this.recordId, { enterpriseId: this.enterpriseId, sourceRevision: revision }));
      if (report.sourceRevision !== revision) throw new Error("Unexpected source revision");
      return report;
    }, active => this.patch({ active, notice: "人工复核报告已由服务器保存；相同源版本会复用同一报告。" }));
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
}
