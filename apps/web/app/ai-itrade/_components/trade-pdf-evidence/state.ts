import { evidenceFailure, validateEvidenceManifest } from "./model";
import type { EvidenceManifest, EvidenceSelectors, TradePdfEvidenceApi } from "./types";

export type EvidenceState = Readonly<{ manifest: EvidenceManifest | null; pending: "read" | "download" | null;
  error: string; notice: string; denied: boolean; unsupported: boolean }>;
const empty = (): EvidenceState => ({ manifest: null, pending: null, error: "", notice: "", denied: false, unsupported: false });
/** Ephemeral scope only: no storage, custom body, model call, object URL or retained Blob. */
export function createEvidenceController(options: { api: TradePdfEvidenceApi; selectors: EvidenceSelectors; canExport: boolean }) {
  let state = empty(), generation = 0, active = true, abort: AbortController | null = null, api = options.api;
  const listeners = new Set<() => void>(), selected = Object.freeze({ ...options.selectors });
  const set = (patch: Partial<EvidenceState>) => { state = { ...state, ...patch }; listeners.forEach(fn => fn()); };
  const cancel = () => { generation++; abort?.abort(); abort = null; };
  async function run(kind: "read" | "download") {
    if (!active || state.pending || state.denied || (kind === "download" && (!options.canExport || !state.manifest || state.unsupported))) return;
    const expected = state.manifest, currentApi = api;
    cancel(); const current = generation, scopedAbort = new AbortController(); abort = scopedAbort;
    set({ pending: kind, error: "", notice: "", ...(kind === "read" ? { manifest: null, unsupported: false } : {}) });
    const currentScope = () => active && current === generation && !scopedAbort.signal.aborted;
    try {
      if (kind === "read") {
        const value = await currentApi.read(selected, scopedAbort.signal);
        if (currentScope()) set({ manifest: validateEvidenceManifest(value, selected), notice: "已核验服务端证据摘要。下载时将再次核验原授权。" });
      } else {
        const file = await currentApi.download(selected, scopedAbort.signal);
        if (!currentScope()) return;
        if (file.digest !== expected!.evidenceDigest.value || file.blob.size !== expected!.download.byteLength
          || file.originalName !== expected!.download.originalName || file.blob.type !== "application/json") throw new Error("Evidence download changed");
        // Root transport consumes the original one-use receipt immediately before original sink.
        currentApi.deliver(file);
        set({ notice: "合成软件证据包已取回。" });
      }
    } catch (error) {
      if (!currentScope()) return;
      const failure = evidenceFailure(error);
      set({ error: failure.message, denied: failure.denied, unsupported: failure.unsupported, manifest: null });
    } finally { if (currentScope()) { abort = null; set({ pending: null }); } }
  }
  return {
    getSnapshot: () => state,
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    read: () => run("read"), download: () => run("download"),
    cancel() { cancel(); set({ pending: null, manifest: null, notice: "本次等待已取消，已选报告保持不变。", error: "" }); },
    clear() { cancel(); set(empty()); },
    dispose() { active = false; cancel(); state = empty(); listeners.clear(); },
    activate() { active = true; },
    updateApi(value: TradePdfEvidenceApi) { if (api !== value) { cancel(); api = value; set(empty()); } },
  };
}
export type EvidenceController = ReturnType<typeof createEvidenceController>;
