import { validateAnswer } from "./model";
import type { SystemKnowledgeAnswer, SystemKnowledgeApi, SystemKnowledgeProps } from "./types";

type Binding = { key: string; query: string; runId?: string; uncertain: boolean };
type Turn = { query: string; answer: SystemKnowledgeAnswer };
export type SystemKnowledgeState = Readonly<{ query: string; answer: SystemKnowledgeAnswer | null; history: readonly Turn[];
  binding: Binding | null; pending: "query" | "read" | null; suspended: boolean; denied: boolean; error: string }>;
const initial = (): SystemKnowledgeState => ({ query: "", answer: null, history: [], binding: null, pending: null, suspended: false, denied: false, error: "" });
const uncertain = (v: SystemKnowledgeAnswer) => !!v.general && (["queued", "running"].includes(v.general.status) ||
  v.general.code === "MODEL_OUTCOME_UNKNOWN" || v.general.status === "unavailable" && ["MODEL_UNAVAILABLE", undefined].includes(v.general.code));

/** Same-session memory only. The opaque original key survives blur; private question/answer text does not. */
export function createSystemKnowledgeController(options: { api: SystemKnowledgeApi; enterpriseId: string;
  permissions: SystemKnowledgeProps["permissions"]; requestKey?: () => string }) {
  let api = options.api, state = initial(), epoch = 0, disposed = false, abort: AbortController | null = null;
  const listeners = new Set<VoidFunction>();
  const set = (patch: Partial<SystemKnowledgeState>) => { state = { ...state, ...patch }; listeners.forEach(f => f()); };
  const cancel = () => { epoch++; abort?.abort(); abort = null; };
  const allowed = () => !disposed && !state.denied && !state.suspended && options.permissions.view && options.permissions.query;
  async function run(kind: "query" | "read", operation: (signal: AbortSignal, live: () => boolean) => Promise<void>) {
    if (!allowed() || state.pending) return;
    const generation = ++epoch; abort = new AbortController();
    const live = () => !disposed && generation === epoch;
    set({ pending: kind, error: "" });
    try { await operation(abort.signal, live); }
    catch (error) {
      if (!live()) return;
      const v = error && typeof error === "object" ? error as { status?: number; name?: string } : {};
      if ([401, 403].includes(Number(v.status))) { cancel(); set({ ...initial(), denied: true, error: "当前授权已变化，请重新确认会话和企业。" }); }
      else if (v.name === "AbortError") controller.clearPrivate();
      else set({ error: kind === "query" ? "查询未完成，不能判断是否有记录。原请求已保留，请使用原请求重试。" :
        "同步未完成。保留原 Run，可稍后继续同步；不会自动重新提交。" });
    } finally { if (live()) { abort = null; set({ pending: null }); } }
  }
  const controller = {
    getSnapshot: () => state,
    subscribe(f: VoidFunction) { listeners.add(f); return () => { listeners.delete(f); }; },
    setApi(next: SystemKnowledgeApi) { api = next; },
    start() { disposed = false; },
    dispose() { disposed = true; cancel(); set(initial()); },
    clearPrivate() {
      const receipt = state.binding ? { ...state.binding, query: "" } : null;
      cancel(); set({ ...initial(), binding: receipt, suspended: true });
    },
    resume() { if (!disposed && !state.denied) set({ suspended: false, error: "" }); },
    setQuery(query: string) { if (allowed() && !state.pending && (!state.binding || !state.binding.query)) set({ query: query.slice(0, 500) }); },
    newQuestion() {
      if (!allowed() || state.pending || state.binding?.uncertain) return;
      const history = state.answer ? [...state.history, { query: state.binding?.query || state.query, answer: state.answer }].slice(-8) : state.history;
      set({ query: "", answer: null, binding: null, error: "", history });
    },
    submit() {
      if (!allowed() || state.pending || !state.query.trim()) return Promise.resolve();
      if (state.binding?.runId) return controller.read(); // A known Run can ONLY be read, never resubmitted.
      const query = state.binding?.query || state.query.trim();
      const binding: Binding = { key: state.binding?.key ?? (options.requestKey?.() ?? globalThis.crypto.randomUUID()), query, uncertain: true };
      set({ binding, answer: null });
      return run("query", async (signal, live) => {
        const raw = await api.query(options.enterpriseId, query, binding.key, signal);
        if (!live()) return;
        const answer = validateAnswer(raw);
        api.deliver(raw, () => { if (live()) set({ answer, binding: { ...binding, uncertain: uncertain(answer), runId: answer.general?.runId } }); });
      });
    },
    read() {
      const binding = state.binding;
      if (!allowed() || !options.permissions.aiRead || state.pending || !binding?.runId) return Promise.resolve();
      return run("read", async (signal, live) => {
        const raw = await api.read(options.enterpriseId, binding.runId!, signal);
        if (!live()) return;
        const answer = validateAnswer(raw, binding.runId);
        api.deliver(raw, () => {
          if (!live()) return;
          set({ answer: state.answer ? { ...state.answer, general: answer.general } : answer,
            binding: { ...binding, uncertain: uncertain(answer) } });
        });
      });
    },
  };
  return controller;
}
export type SystemKnowledgeController = ReturnType<typeof createSystemKnowledgeController>;
