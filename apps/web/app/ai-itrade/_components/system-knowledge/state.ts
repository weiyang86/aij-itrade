import { validateAnswer } from "./model";
import type { SavedKnowledgeRun, SystemConversation, SystemKnowledgeAnswer, SystemKnowledgeApi, SystemKnowledgeProps } from "./types";

type Binding = { key: string; query: string; runId?: string; uncertain: boolean; conversation?: SystemConversation };
type Turn = { query: string; answer: SystemKnowledgeAnswer };
export type SystemKnowledgeState = Readonly<{ query: string; answer: SystemKnowledgeAnswer | null; history: readonly Turn[];
  binding: Binding | null; pending: "query" | "read" | null; suspended: boolean; denied: boolean; error: string }>;
const initial = (): SystemKnowledgeState => ({ query: "", answer: null, history: [], binding: null, pending: null, suspended: false, denied: false, error: "" });
const uncertain = (v: SystemKnowledgeAnswer) => {
  const m = v.chat ?? v.general;
  return !!m && (["queued", "running"].includes(m.status) || m.code === "MODEL_OUTCOME_UNKNOWN" ||
    m.status === "unavailable" && ["MODEL_UNAVAILABLE", undefined].includes(m.code));
};
function conversation(turns: readonly Turn[]): SystemConversation {
  const recent = turns.filter(turn => !turn.answer.lookup).slice(-3), last = recent.at(-1)?.answer;
  const history = recent.flatMap(t => [{ role: "user" as const, content: t.query.slice(0, 1500) },
    { role: "assistant" as const, content: (t.answer.general?.text ?? t.answer.answer).slice(0, 1500) }]).filter(h => h.content.trim());
  while (JSON.stringify(history).length > 11000) history.splice(0, 2);
  return { history, ...(last ? { continuation: last.chat?.runId ? { runId: last.chat.runId,
    sources: last.citations.filter(c => last.chat?.citationIds?.includes(c.citationId ?? "")).map(c => ({ domain: c.domain, id: c.id })) } :
    { sources: last.citations.map(c => ({ domain: c.domain, id: c.id })) } } : {}) };
}

/** Same-session memory only. Every question freezes history/key once; polling never submits. */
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
      if ([401, 403, 404, 410].includes(Number(v.status))) { cancel(); set({ ...initial(), denied: true, error: "当前会话或资料授权已变化，请重新确认企业和来源。" }); }
      else if (v.name === "AbortError") set({ error: "会话正在重新确认。原请求已保留，可稍后继续。" });
      else set({ error: kind === "query" ? "查询未完成，不能判断是否有记录。原请求已保留，请使用原请求重试。" :
        "本次回答暂未更新，可以稍后继续查看。原请求已保留。" });
    } finally { if (live()) { abort = null; set({ pending: null }); } }
  }
  const controller = {
    getSnapshot: () => state,
    subscribe(f: VoidFunction) { listeners.add(f); return () => { listeners.delete(f); }; },
    setApi(next: SystemKnowledgeApi) { api = next; },
    start() { disposed = false; },
    dispose() { disposed = true; cancel(); set(initial()); },
    clearPrivate() {
      const receipt = state.binding ? { ...state.binding, query: "", conversation: undefined } : null;
      cancel(); set({ ...initial(), binding: receipt, suspended: true });
    },
    resume() { if (!disposed && !state.denied) set({ suspended: false, error: "" }); },
    setQuery(query: string) { if (allowed() && !state.pending && (!state.binding?.uncertain || !state.binding.query)) set({ query: query.slice(0, 500) }); },
    newQuestion() {
      if (!allowed() || state.pending || state.binding?.uncertain) return;
      const history = state.answer ? [...state.history, { query: state.binding?.query || state.query, answer: state.answer }].slice(-8) : state.history;
      set({ query: "", answer: null, binding: null, error: "", history });
    },
    resetConversation() {
      if (!allowed() || state.pending || state.binding?.uncertain) return;
      cancel(); set(initial());
    },
    switchConversation(previous?: SystemKnowledgeState) {
      if (!allowed() || state.pending === "query") return false;
      cancel(); set(previous ? { ...previous, pending: null } : initial());
      return true;
    },
    restore(runs: readonly SavedKnowledgeRun[]) {
      if (!controller.switchConversation()) return Promise.resolve();
      return run("read", async (signal, live) => {
        let restored = false;
        const history: Turn[] = [];
        // Start with the latest answer. Each older turn goes through the same authorization checks.
        for (const record of runs.slice(-9).reverse()) {
          try {
            const raw = await api.read(options.enterpriseId, record.id, signal);
            if (!live()) return;
            const answer = validateAnswer(raw, record.id);
            api.deliver(raw, () => {
              if (!live()) return;
              const turn = { query: record.question, answer };
              if (restored) {
                history.unshift(turn);
                set({ history: [...history] });
              } else {
                restored = true;
                set({ answer, binding: { key: record.id, query: turn.query, runId: record.id, uncertain: uncertain(answer) } });
              }
            });
          } catch (error) {
            if (!live()) return;
            if (!error || typeof error !== "object" || !("status" in error) || ![404, 410].includes(Number(error.status))) throw error;
          }
        }
        if (live() && !restored) set({ error: "此对话的来源已变化或已超过保留期限。" });
      });
    },
    submit() {
      if (!allowed() || state.pending) return Promise.resolve();
      if (state.binding?.runId && state.binding.uncertain) return controller.read();
      if (!state.query.trim()) return Promise.resolve();
      const retry = state.binding?.uncertain ? state.binding : null;
      const history = !retry && state.answer ? [...state.history, { query: state.binding?.query || "", answer: state.answer }].slice(-8) : state.history;
      const query = retry?.query || state.query.trim();
      const binding: Binding = { key: retry?.key ?? (options.requestKey?.() ?? globalThis.crypto.randomUUID()), query, uncertain: true,
        conversation: retry?.conversation ?? conversation(history) };
      set({ binding, answer: null, history });
      return run("query", async (signal, live) => {
        const raw = await api.query(options.enterpriseId, query, binding.key, signal, binding.conversation);
        if (!live()) return;
        const answer = validateAnswer(raw);
        api.deliver(raw, () => { if (live()) set({ answer, query: uncertain(answer) ? query : "",
          binding: { ...binding, uncertain: uncertain(answer), runId: answer.chat?.runId ?? answer.general?.runId } }); });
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
          set({ answer: answer.chat ? answer : state.answer ? { ...state.answer, general: answer.general } : answer,
            query: uncertain(answer) ? state.query : "",
            binding: { ...binding, uncertain: uncertain(answer) } });
        });
      });
    },
  };
  return controller;
}
export type SystemKnowledgeController = ReturnType<typeof createSystemKnowledgeController>;
