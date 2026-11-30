import * as model from "./model";
import type { KnowledgePage, TradeNewsCategory, TradeNewsOriginal, TradeNewsProps, TradeNewsQuestion, TradeNewsSource, TradeNewsSummary } from "./types";

export type TradeNewsState = Readonly<{
  category: TradeNewsCategory; sources: KnowledgePage<TradeNewsSource> | null; selected: TradeNewsSource | null;
  query: string; result: TradeNewsQuestion | null; history: KnowledgePage<TradeNewsSummary> | null;
  original: TradeNewsOriginal | null; busy: string; error: string; denied: boolean; conflict: boolean;
}>;
type Options = Pick<TradeNewsProps, "api" | "permissions" | "onExport"> & { enterpriseId: string; requestKey?: () => string };
const empty = (): TradeNewsState => ({ category: "newspaper", sources: null, selected: null, query: "", result: null, history: null,
  original: null, busy: "", error: "", denied: false, conflict: false });
/** Local transient state only; root's original fence and server authorization remain authoritative. */
export function createTradeNewsController(options: Options) {
  let state = empty(), epoch = 0, startup = 0, pending: AbortController | null = null, disposed = false;
  let retry: { signature: string; key: string } | null = null;
  const listeners = new Set<VoidFunction>();
  const publish = (patch: Partial<TradeNewsState>) => { state = { ...state, ...patch }; listeners.forEach(l => l()); };
  const cancel = () => { epoch++; pending?.abort(); pending = null; };
  const allowed = () => !disposed && options.permissions.view && !!options.enterpriseId && !state.denied;
  async function run<T>(label: string, operation: (signal: AbortSignal) => Promise<T>, accept: (value: T) => void) {
    if (!allowed()) return;
    cancel(); const ticket = epoch, controller = new AbortController(); pending = controller;
    publish({ busy: label, error: "" });
    try {
      const value = await operation(controller.signal);
      if (disposed || ticket !== epoch || controller.signal.aborted) return;
      accept(value);
    } catch (error) {
      if (disposed || ticket !== epoch || controller.signal.aborted) return;
      const f = model.failure(error);
      if (f.cancelled) return;
      if (f.purge) {
        retry = null;
        publish({ result: null, original: null, history: null, sources: null, selected: null, conflict: f.status === 409,
          ...(f.denied ? { query: "", denied: true } : {}) });
      }
      publish({ error: f.message });
    } finally { if (!disposed && ticket === epoch) { pending = null; publish({ busy: "" }); } }
  }
  const controller = {
    getSnapshot: () => state,
    subscribe(listener: VoidFunction) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    clearPrivate() { startup++; cancel(); retry = null; state = empty(); publish({}); },
    dispose() { disposed = true; controller.clearPrivate(); },
    async start() { const run = ++startup; disposed = false; if (!allowed()) return; await controller.loadSources(1); if (run === startup && !state.error && allowed()) await controller.loadHistory(1); },
    setQuery(query: string) { if (!allowed() || state.busy || !options.permissions.operate) return; if (query !== state.query) retry = null; publish({ query }); },
    selectSource(id: string) {
      if (!allowed() || state.busy) return;
      const selected = state.sources?.items.find(s => `${s.sourceDocumentId}:${s.sourceRevision}` === id) ?? null;
      retry = null; publish({ selected, result: null, original: null, conflict: false, error: "" });
    },
    async chooseCategory(category: TradeNewsCategory) {
      if (!allowed() || !Object.hasOwn({ newspaper: 1, industry: 1, policy: 1 }, category)) return;
      cancel(); retry = null; publish({ category, sources: null, selected: null, result: null, original: null, conflict: false });
      await controller.loadSources(1);
    },
    async loadSources(page = 1) {
      const category = state.category;
      await run("sources", async signal => model.page(await options.api.sources(options.enterpriseId, category, page, 20, signal), page,
        value => model.source(value, category), row => `${row.sourceDocumentId}:${row.sourceRevision}`), sources => {
        // Explicit re-selection is necessary after any reload/version conflict.
        retry = null; publish({ sources, selected: null, result: null, original: null, conflict: false });
      });
    },
    async loadHistory(page = 1) {
      await run("history", async signal => model.page(await options.api.list(options.enterpriseId, page, 20, signal), page, model.summary, row => row.question.id), history => publish({ history }));
    },
    async submit() {
      if (!allowed() || !options.permissions.operate || state.busy || state.conflict || !state.selected || !state.query.trim() || state.query.length > 500 || state.query.includes("\0")) return;
      const selected = state.selected, query = state.query;
      const signature = JSON.stringify([selected.sourceDocumentId, selected.sourceRevision, query]);
      if (!retry || retry.signature !== signature) retry = { signature, key: (options.requestKey ?? (() => crypto.randomUUID()))() };
      const idempotencyKey = retry.key;
      publish({ result: null, original: null });
      await run("submit", async signal => {
        const value = model.question(await options.api.submit({ enterpriseId: options.enterpriseId, sourceDocumentId: selected.sourceDocumentId,
          sourceRevision: selected.sourceRevision, question: query, idempotencyKey }, signal), undefined, selected);
        if (value.query !== query) throw new Error("Mismatched trade news question"); return value;
      }, result => publish({ result }));
    },
    async open(id: string) {
      publish({ result: null, original: null });
      await run("read", async signal => model.question(await options.api.read(options.enterpriseId, id, signal), id), result => publish({ result }));
    },
    async openSource() {
      const selected = state.result; if (!selected || !selected.question.citations.length || state.busy) return;
      publish({ original: null });
      await run("source", async signal => model.original(await options.api.source(options.enterpriseId, selected.question.id, signal), selected, signal), original => publish({ original }));
    },
    closeSource() { publish({ original: null }); },
    async exportQuestion() {
      const selected = state.result;
      if (!selected || !options.permissions.export || !options.onExport || state.busy) return;
      await run("export", async signal => model.exportData(await options.api.exportQuestion(options.enterpriseId, selected.question.id, signal), selected, options.enterpriseId), value => {
        // No await between final local lifecycle check and original fence receipt sink.
        options.onExport!(value);
      });
    },
  };
  return controller;
}
export type TradeNewsController = ReturnType<typeof createTradeNewsController>;
