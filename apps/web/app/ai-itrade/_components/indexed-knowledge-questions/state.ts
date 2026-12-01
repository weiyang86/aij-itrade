import * as model from "./model";
import type { IndexedKnowledgeQuestionsProps, IndexedQuestion, IndexedQuestionCitation, IndexedQuestionSummary, IndexSummary, Page } from "./types";

export type IndexedKnowledgeQuestionsState = Readonly<{
  indexes: Page<IndexSummary> | null; selected: IndexSummary | null; query: string; result: IndexedQuestion | null;
  history: Page<IndexedQuestionSummary> | null; citation: IndexedQuestionCitation | null; busy: string; error: string; denied: boolean; conflict: boolean;
}>;
type Options = Pick<IndexedKnowledgeQuestionsProps, "api" | "permissions"> & { enterpriseId: string; requestKey?: () => string };
const empty = (): IndexedKnowledgeQuestionsState => ({ indexes: null, selected: null, query: "", result: null, history: null, citation: null,
  busy: "", error: "", denied: false, conflict: false });
/** Transient controlled state; server owner and original host identity fence remain authoritative. */
export function createIndexedKnowledgeQuestionsController(options: Options) {
  let state = empty(), epoch = 0, startup = 0, pending: AbortController | null = null, disposed = false;
  let retry: { signature: string; key: string } | null = null;
  const listeners = new Set<VoidFunction>();
  const publish = (patch: Partial<IndexedKnowledgeQuestionsState>) => { state = { ...state, ...patch }; listeners.forEach(l => l()); };
  const cancel = () => { epoch++; pending?.abort(); pending = null; };
  const allowed = () => !disposed && options.api !== null && options.permissions.view && options.permissions.query && !!options.enterpriseId && !state.denied;
  async function run<T>(label: string, operation: (signal: AbortSignal) => Promise<T>, accept: (v: T) => void) {
    if (!allowed()) return;
    cancel(); const ticket = epoch, abort = new AbortController(); pending = abort;
    publish({ busy: label, error: "" });
    try { const value = await operation(abort.signal); if (!disposed && ticket === epoch && !abort.signal.aborted) accept(value); }
    catch (error) {
      if (disposed || ticket !== epoch || abort.signal.aborted) return;
      const f = model.failure(error); if (f.cancelled) return;
      if (f.purge) { retry = null; publish({ result: null, citation: null, history: null, indexes: null, selected: null, conflict: f.status === 409,
        ...(f.denied ? { query: "", denied: true } : {}) }); }
      publish({ error: f.message });
    } finally { if (!disposed && ticket === epoch) { pending = null; publish({ busy: "" }); } }
  }
  const controller = {
    getSnapshot: () => state,
    subscribe(listener: VoidFunction) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    clearPrivate() { startup++; cancel(); retry = null; state = empty(); publish({}); },
    dispose() { disposed = true; controller.clearPrivate(); },
    async start() { const turn = ++startup; disposed = false; if (!allowed()) return; await controller.loadIndexes(1); if (turn === startup && !state.error && allowed()) await controller.loadHistory(1); },
    setQuery(query: string) {
      if (!allowed() || state.busy || !options.permissions.operate || !options.permissions.modelExecute) return;
      if (model.normalizeQuestion(query) !== model.normalizeQuestion(state.query)) retry = null;
      publish({ query });
    },
    selectIndex(id: string) {
      if (!allowed() || state.busy) return;
      retry = null; publish({ selected: state.indexes?.items.find(i => i.id === id) ?? null, result: null, citation: null, conflict: false, error: "" });
    },
    async loadIndexes(page = 1) {
      await run("indexes", async signal => model.page(await options.api!.indexes(options.enterpriseId, page, 20, signal), page, v => model.index(v, true), v => v.id), indexes => {
        retry = null; publish({ indexes, selected: null, result: null, citation: null, conflict: false });
      });
    },
    async loadHistory(page = 1) {
      await run("history", async signal => model.page(await options.api!.list(options.enterpriseId, page, 20, signal), page, model.summary, v => v.question.id), history => publish({ history }));
    },
    async submit() {
      if (!allowed() || !options.permissions.operate || !options.permissions.modelExecute || state.busy || state.conflict || !state.selected || !model.validQuestion(state.query)) return;
      const selected = state.selected, query = model.normalizeQuestion(state.query), signature = JSON.stringify([selected.id, selected.contentDigest, query]);
      if (!retry || retry.signature !== signature) retry = { signature, key: (options.requestKey ?? (() => crypto.randomUUID()))() };
      const requestKey = retry.key; publish({ result: null, citation: null });
      await run("submit", async signal => {
        const value = model.question(await options.api!.submit({ enterpriseId: options.enterpriseId, indexId: selected.id, query, requestKey }, signal), undefined, selected);
        if (value.query !== query) throw new Error("INDEXED_KNOWLEDGE_SUBMISSION_MISMATCH"); return value;
      }, result => publish({ result }));
    },
    async open(id: string) {
      if (!allowed() || state.busy) return;
      publish({ result: null, citation: null });
      await run("read", async signal => model.question(await options.api!.read(options.enterpriseId, id, signal), id), result => publish({ result }));
    },
    async openCitation(chunkId: string) {
      const selected = state.result; if (!selected || state.busy || !selected.inputChunks.some(c => c.id === chunkId)) return;
      publish({ citation: null });
      await run("citation", async signal => model.citation(await options.api!.citation(options.enterpriseId, selected.question.id, chunkId, signal), selected, chunkId), citation => publish({ citation }));
    },
    closeCitation() { publish({ citation: null }); },
  };
  return controller;
}
export type IndexedKnowledgeQuestionsController = ReturnType<typeof createIndexedKnowledgeQuestionsController>;
