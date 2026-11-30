import type { ModelOperationsApi, ModelOperationsState, RunDetail, RunFilters, RunMetadata, RunsPage } from "./types";

const base = "/plugins/ai-itrade/admin/model-operations/runs";
export const safeRunId = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(id);
export function safeSourceHref(value: unknown): string | null {
  return typeof value === "string" && /^\/admin\/plugins\/ai-itrade\/records\/(marketing|trade)\?enterpriseId=[A-Za-z0-9_-]{1,128}$/.test(value) ? value : null;
}
function message(error: unknown) {
  const status = error && typeof error === "object" && "status" in error ? error.status : 503;
  return status === 400 ? "筛选格式无效，请使用含时区的 ISO 时间。" : status === 401 ? "登录已失效，请重新登录。"
    : status === 403 ? "没有运行查看或导出权限，请重新验证访问。" : status === 404 ? "运行不存在或已不可访问，请刷新。" : "运行记录读取失败，请检查服务状态后重试。";
}
export function createModelOperationsStore(initialApi: ModelOperationsApi | undefined, canRead: boolean, canExport: boolean) {
  let api = initialApi, alive = true, listSequence = 0, detailSequence = 0, exportSequence = 0;
  const empty = (): ModelOperationsState => ({ filters: {}, list: null, detail: null, runId: "", listLoading: false, detailLoading: false, exportLoading: false, error: "" });
  let state = empty();
  const listeners = new Set<() => void>();
  const update = (patch: Partial<ModelOperationsState>) => { if (alive) { state = { ...state, ...patch }; listeners.forEach(listener => listener()); } };
  const enabled = () => alive && canRead && !!api;
  const clearDetail = () => { detailSequence++; exportSequence++; update({ detail: null, runId: "", detailLoading: false, exportLoading: false }); };
  async function list(page = 1, pageSize = state.list?.pageSize ?? 25) {
    if (!enabled() || !Number.isInteger(page) || page < 1 || ![10, 25, 50, 100].includes(pageSize)) return;
    clearDetail(); const sequence = ++listSequence;
    update({ list: null, listLoading: true, error: "" });
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    for (const [key, value] of Object.entries(state.filters)) if (value) params.set(key, value);
    try {
      const result = await api!<RunsPage>(base + "?" + params);
      if (alive && sequence === listSequence) update({ list: result });
    } catch (error) { if (alive && sequence === listSequence) update({ list: null, error: message(error) }); }
    finally { if (alive && sequence === listSequence) update({ listLoading: false }); }
  }
  async function read(runId: string) {
    if (!enabled() || !safeRunId(runId)) return;
    clearDetail(); const sequence = ++detailSequence;
    update({ runId, detailLoading: true, error: "" });
    try {
      const result = await api!<RunDetail>(base + "/" + runId);
      if (result.runId !== runId) throw new Error("Invalid run response");
      if (alive && sequence === detailSequence) update({ detail: result });
    } catch (error) { if (alive && sequence === detailSequence) update({ detail: null, error: message(error) }); }
    finally { if (alive && sequence === detailSequence) update({ detailLoading: false }); }
  }
  async function exportMetadata(download: (value: RunMetadata, filename: string) => void) {
    if (!enabled() || !canExport || !state.detail || state.detailLoading || state.exportLoading) return;
    const runId = state.detail.runId, sequence = ++exportSequence;
    update({ exportLoading: true, error: "" });
    try {
      // Always fetch and reauthorize. Never export a cached detail or retain a download URL.
      const value = await api!<RunMetadata>(base + "/" + runId + "/export");
      if (value.format !== "ai-itrade.run-metadata.v1" || value.redacted !== true || value.run.runId !== runId) throw new Error("Invalid export response");
      if (alive && sequence === exportSequence && state.detail?.runId === runId) download(value, `run-${runId}.json`);
    } catch (error) { if (alive && sequence === exportSequence) update({ detail: null, error: message(error) }); }
    finally { if (alive && sequence === exportSequence) update({ exportLoading: false }); }
  }
  return {
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    getSnapshot: () => state,
    setApi(value: ModelOperationsApi | undefined) { api = value; },
    activate() { alive = true; },
    start: () => list(), list, read, exportMetadata, closeDetail: clearDetail,
    async apply(filters: RunFilters) {
      const next: RunFilters = {};
      for (const key of ["status", "modelCode", "startAt", "endAt"] as const) {
        const value = filters[key]?.trim(); if (value) Object.assign(next, { [key]: value });
      }
      update({ filters: next }); await list(1);
    },
    invalidate() { listSequence++; clearDetail(); update({ list: null, listLoading: false, error: "" }); },
    accessFailed(error: unknown) { listSequence++; clearDetail(); update({ list: null, listLoading: false, error: message(error) }); },
    dispose() { alive = false; listSequence++; detailSequence++; exportSequence++; state = empty(); listeners.clear(); },
  };
}
export type ModelOperationsStore = ReturnType<typeof createModelOperationsStore>;
