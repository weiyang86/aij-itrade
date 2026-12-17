import * as model from "./model";
import type { SharingPage, SharedKnowledgeOriginal, SharedKnowledgeQuestionsProps, SharedKnowledgeQuestion, SharedKnowledgeSource, SharedKnowledgeSummary } from "./types";

export type SharedKnowledgeQuestionsState = Readonly<{
  sources: SharingPage<SharedKnowledgeSource> | null; selected: SharedKnowledgeSource | null;
  query: string; result: SharedKnowledgeQuestion | null; history: SharingPage<SharedKnowledgeSummary> | null;
  original: SharedKnowledgeOriginal | null; busy: string; error: string; denied: boolean; conflict: boolean;
}>;
type Options = Pick<SharedKnowledgeQuestionsProps, "api" | "permissions" | "onExport" | "fixedSource"> & { enterpriseId: string; requestKey?: () => string };
const empty = (): SharedKnowledgeQuestionsState => ({ sources: null, selected: null, query: "", result: null, history: null,
  original: null, busy: "", error: "", denied: false, conflict: false });
/** Local transient state only; root's original fence and server authorization remain authoritative. */
export function createSharedKnowledgeQuestionsController(options: Options) {
  let state = empty(), epoch = 0, startup = 0, pending: AbortController | null = null, disposed = false;
  let retry: { signature: string; key: string } | null = null;
  const listeners = new Set<VoidFunction>();
  const publish = (patch: Partial<SharedKnowledgeQuestionsState>) => { state = { ...state, ...patch }; listeners.forEach(l => l()); };
  const cancel = () => { epoch++; pending?.abort(); pending = null; };
  const allowed = () => !disposed && options.api !== null && options.permissions.view && !!options.enterpriseId && !state.denied;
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
    async start() {
      const started = ++startup; disposed = false;
      if (!allowed()) return;
      if (options.fixedSource) {
        await run("sources", async () => model.source(options.fixedSource, options.enterpriseId), selected => publish({ selected }));
        return;
      }
      await controller.loadSources(1);
      if (started === startup && !state.error && allowed()) await controller.loadHistory(1);
    },
    setQuery(query: string) {
      if (!allowed() || state.busy || !options.permissions.operate) return;
      if (model.normalizeQuestion(query) !== model.normalizeQuestion(state.query)) retry = null;
      publish({ query });
    },
    selectSource(id: string) {
      if (!allowed() || state.busy || options.fixedSource) return;
      const selected = state.sources?.items.find(s => s.id === id) ?? null;
      retry = null; publish({ selected, result: null, original: null, conflict: false, error: "" });
    },
    async loadSources(page = 1) {
      if (options.fixedSource) return;
      await run("sources", async signal => model.page(await options.api!.sources(options.enterpriseId, page, 20, signal), page,
        value => model.source(value, options.enterpriseId), row => row.id), sources => {
        // Explicit re-selection is necessary after any reload/version conflict.
        retry = null; publish({ sources, selected: null, result: null, original: null, conflict: false });
      });
    },
    async loadHistory(page = 1) {
      if (options.fixedSource) return;
      await run("history", async signal => model.page(await options.api!.list(options.enterpriseId, page, 20, signal), page, value => model.summary(value, options.enterpriseId), row => row.question.id), history => publish({ history }));
    },
    async submit() {
      if (!allowed() || !options.permissions.operate || state.busy || state.conflict || !state.selected || !model.normalizeQuestion(state.query) || model.normalizeQuestion(state.query).length > 500 || state.query.includes("\0")) return;
      const selected = state.selected, query = model.normalizeQuestion(state.query);
      const signature = JSON.stringify([selected.id, selected.sourceRevision, selected.sourceDigest, query]);
      if (!retry || retry.signature !== signature) retry = { signature, key: (options.requestKey ?? (() => crypto.randomUUID()))() };
      const idempotencyKey = retry.key;
      publish({ result: null, original: null });
      await run("submit", async signal => {
        const value = model.question(await options.api!.submit({ enterpriseId: options.enterpriseId, publicationId: selected.id, question: query, idempotencyKey }, signal), undefined, selected, options.enterpriseId);
        if (value.query !== query) throw new Error("Mismatched shared knowledge question"); return value;
      }, result => publish({ result }));
    },
    async open(id: string) {
      if (!allowed() || state.busy || (options.fixedSource && state.result?.question.id !== id)) return;
      const expected = options.fixedSource ? state.selected ?? undefined : undefined;
      publish({ result: options.fixedSource ? state.result : null, original: null });
      await run("read", async signal => model.question(await options.api!.read(options.enterpriseId, id, signal), id, expected, options.enterpriseId), result => publish({ result }));
    },
    async openSource() {
      const selected = state.result; if (!selected || !selected.question.citations.length || state.busy) return;
      publish({ original: null });
      await run("source", async signal => model.original(await options.api!.source(options.enterpriseId, selected.question.id, signal), selected, signal), original => publish({ original }));
    },
    closeSource() { publish({ original: null }); },
    async exportQuestion() {
      const selected = state.result;
      if (!selected || !options.permissions.export || !options.onExport || state.busy) return;
      await run("export", async signal => model.exportData(await options.api!.exportQuestion(options.enterpriseId, selected.question.id, signal), selected, options.enterpriseId), value => {
        // No await between final local lifecycle check and original fence receipt sink.
        options.onExport!(value);
      });
    },
  };
  return controller;
}
export type SharedKnowledgeQuestionsController = ReturnType<typeof createSharedKnowledgeQuestionsController>;
