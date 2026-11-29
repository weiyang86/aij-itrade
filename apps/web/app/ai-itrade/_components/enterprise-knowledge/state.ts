import { knowledgeFailure, validateDocument, validatePage, validateQuestion, validateSearch, validateSource, validateSummary } from "./model";
import type { EnterpriseKnowledgeApi, EnterpriseKnowledgeProps, KnowledgeDocument, KnowledgeEvidence, KnowledgePage, KnowledgeQuestion, KnowledgeQuestionSummary, KnowledgeSearch, KnowledgeSource } from "./types";

export type DocumentDraft = { id?: string; documentCode: string; title: string; content: string; status: "active" | "inactive"; expectedUpdatedAt?: string };
export type EnterpriseKnowledgeState = Readonly<{
  documents: KnowledgePage<KnowledgeDocument> | null; document: KnowledgeDocument | null; draft: DocumentDraft | null;
  page: number; status: "active" | "inactive" | "all"; query: string; searchedQuery: string;
  search: KnowledgeSearch | null; source: KnowledgeSource | null;
  questionQuery: string; question: KnowledgeQuestion | null; questionPage: number; history: KnowledgePage<KnowledgeQuestionSummary> | null;
  questionBinding: { query: string; key: string } | null;
  pending: string | null; error: string; notice: string; denied: boolean; suspended: boolean;
}>;
const initial = (): EnterpriseKnowledgeState => ({ documents: null, document: null, draft: null, page: 1, status: "all", query: "", searchedQuery: "",
  search: null, source: null, questionQuery: "", question: null, questionPage: 1, history: null, questionBinding: null,
  pending: null, error: "", notice: "", denied: false, suspended: false });

/** Memory only; identity, own visibility, CAS and commit fencing remain with the server owners. */
export function createEnterpriseKnowledgeController(options: {
  api: EnterpriseKnowledgeApi; enterpriseId: string; permissions: EnterpriseKnowledgeProps["permissions"];
  questionsEnabled?: boolean; requestKey?: () => string;
}) {
  let api = options.api, state = initial(), epoch = 0, disposed = false, abort: AbortController | null = null;
  const listeners = new Set<VoidFunction>();
  const set = (patch: Partial<EnterpriseKnowledgeState>) => { state = { ...state, ...patch }; listeners.forEach(listener => listener()); };
  const cancel = () => { epoch++; abort?.abort(); abort = null; };
  const canView = () => !disposed && !state.denied && !state.suspended && options.permissions.view;
  const canManage = () => canView() && options.permissions.manage;
  const canWrite = () => canManage() && options.permissions.operate;
  const canQuery = () => canView() && options.permissions.query;
  const canQuestion = () => canQuery() && options.permissions.operate && options.questionsEnabled === true;
  async function run(kind: string, operation: (signal: AbortSignal, active: () => boolean) => Promise<void>) {
    if (!canView() || state.pending) return;
    const ticket = ++epoch; abort = new AbortController();
    const active = () => !disposed && ticket === epoch;
    set({ pending: kind, error: "", notice: "" });
    try { await operation(abort.signal, active); }
    catch (error) {
      if (!active()) return;
      const failure = knowledgeFailure(error);
      if (failure.denied) { cancel(); set({ ...initial(), denied: true, error: failure.message }); }
      else if (failure.cancelled) { cancel(); set({ ...initial(), suspended: true, notice: "读取已取消，请在当前授权范围内重新加载。" }); }
      else set({ error: failure.message,
        ...([404, 409, 410].includes(failure.status) ? { document: null, source: null, search: null, question: null, history: null } : {}),
        ...(failure.status === 404 ? { draft: null } : {}) });
    } finally { if (active()) { abort = null; set({ pending: null }); } }
  }
  const controller = {
    getSnapshot: () => state,
    subscribe(listener: VoidFunction) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    setApi(next: EnterpriseKnowledgeApi) { api = next; },
    start() { disposed = false; return canManage() ? controller.loadDocuments(1) : Promise.resolve(); },
    dispose() { disposed = true; cancel(); set(initial()); },
    clearPrivate() { cancel(); set({ ...initial(), suspended: true, notice: "资料已收起，请重新加载当前企业资料。" }); },
    resume() { if (disposed || state.denied) return Promise.resolve(); set({ suspended: false, notice: "" }); return canManage() ? controller.loadDocuments(1) : Promise.resolve(); },
    loadDocuments(page = state.page, status = state.status) {
      if (!canManage() || state.pending || !Number.isSafeInteger(page) || page < 1 || page > 10000) return Promise.resolve();
      set({ documents: null, document: null, source: null, page, status });
      return run("documents", async (signal, active) => {
        const result = await api.list(options.enterpriseId, page, status, signal);
        if (active()) set({ documents: validatePage(result, page, v => validateDocument(v)) });
      });
    },
    newDocument() {
      if (!canWrite() || state.pending) return;
      set({ draft: { documentCode: "", title: "", content: "", status: "active" }, document: null, error: "", notice: "" });
    },
    changeDraft(patch: Partial<Pick<DocumentDraft, "documentCode" | "title" | "content" | "status">>) {
      if (canWrite() && !state.pending && state.draft) set({ draft: { ...state.draft, ...patch } });
    },
    closeDraft() { if (!state.pending) set({ draft: null, document: null }); },
    openDocument(id: string, edit = false) {
      if (!canManage() || (edit && !canWrite()) || state.pending) return Promise.resolve();
      set({ document: null, source: null, ...(edit ? { draft: null } : {}) });
      return run("document", async (signal, active) => {
        const result = validateDocument(await api.read(options.enterpriseId, id, signal), id);
        if (active()) set({ document: result, ...(edit ? { draft: { id: result.id, documentCode: result.documentCode,
          title: result.title, content: result.content, status: result.status, expectedUpdatedAt: result.updatedAt } } : {}) });
      });
    },
    /** Load latest beside the preserved draft; adopting a new CAS version requires an explicit user action. */
    readLatest() {
      if (!state.draft?.id) return Promise.resolve();
      return controller.openDocument(state.draft.id);
    },
    adoptLatestVersion() {
      if (!canWrite() || state.pending || !state.draft?.id || state.document?.id !== state.draft.id) return;
      set({ draft: { ...state.draft, expectedUpdatedAt: state.document.updatedAt }, notice: "已采用当前版本标识。请人工核对并合并正文后再保存。", error: "" });
    },
    save() {
      const draft = state.draft;
      if (!canWrite() || !draft || !draft.title.trim() || !draft.content.trim() || state.pending) return Promise.resolve();
      return run("save", async (signal, active) => {
        let raw: KnowledgeDocument;
        if (draft.id) {
          if (!draft.expectedUpdatedAt) throw new Error("Missing document version");
          raw = await api.update(options.enterpriseId, draft.id, draft.expectedUpdatedAt,
            { title: draft.title, content: draft.content, status: draft.status }, signal);
        } else raw = await api.create(options.enterpriseId, { documentCode: draft.documentCode, title: draft.title, content: draft.content }, signal);
        const result = validateDocument(raw, draft.id);
        if (active()) set({ document: result, draft: null, documents: null, source: null, search: null, question: null, history: null,
          notice: "资料已保存，请刷新列表。当前版本以保存时间为准。" });
      });
    },
    importFile(file: File, resumeFromPicker = false) {
      // A native picker can blur the page. Selecting a file is a deliberate new
      // action; allow it to resume the cleared view, never restore previous data.
      if (resumeFromPicker && state.suspended && !state.denied && !disposed) set({ suspended: false });
      if (!canWrite() || state.pending) return Promise.resolve();
      if (!file.size || file.size > 50 * 1024 || !/\.(txt|md|csv)$/i.test(file.name)) {
        set({ error: "请选择不超过 50KiB 的 UTF-8 .txt、.md 或 .csv 文件。" }); return Promise.resolve();
      }
      return run("import", async (signal, active) => {
        const result = validateDocument(await api.importFile(options.enterpriseId, file, `import-${crypto.randomUUID()}`, file.name.slice(0, 160), signal));
        if (active()) set({ document: result, documents: null, notice: "资料已导入，请刷新列表查看。CSV 原文展示为解析后的 Row N 字段文本。" });
      });
    },
    setQuery(query: string) { if (canQuery() && !state.pending) set({ query, search: null, source: null }); },
    search() {
      const query = state.query.trim();
      if (!canQuery() || !query || state.pending) return Promise.resolve();
      set({ search: null, source: null });
      return run("search", async (signal, active) => {
        const result = validateSearch(await api.query(options.enterpriseId, query, signal));
        if (active()) set({ search: result, searchedQuery: query });
      });
    },
    source(evidence: KnowledgeEvidence) {
      if (!canQuery() || state.pending || !state.search?.citations.includes(evidence)) return Promise.resolve();
      set({ source: null });
      return run("source", async (signal, active) => {
        const result = await validateSource(await api.source(options.enterpriseId, evidence, state.searchedQuery, signal),
          { documentId: evidence.documentId, updatedAt: evidence.updatedAt, title: evidence.title, documentCode: evidence.documentCode, excerpt: evidence.excerpt }, signal);
        if (active()) set({ source: result });
      });
    },
    closeSource() { if (!state.pending) set({ source: null, document: null }); },
    setQuestionQuery(query: string) { if (canQuestion() && !state.pending && !state.questionBinding) set({ questionQuery: query }); },
    newQuestion() { if (canQuestion() && !state.pending) set({ question: null, questionBinding: null, questionQuery: "", error: "" }); },
    submitQuestion() {
      const query = state.questionQuery.trim();
      if (!canQuestion() || !query || state.pending) return Promise.resolve();
      return run("question-submit", async (signal, active) => {
        const binding = state.questionBinding ?? { query, key: (options.requestKey ?? (() => crypto.randomUUID()))() };
        set({ questionBinding: binding, question: null, source: null });
        const result = validateQuestion(await api.submitQuestion(options.enterpriseId, binding.query, binding.key, signal));
        if (active()) set({ question: result, notice: "问题已提交原异步任务。可手动刷新同一任务，不会自动重试模型。" });
      });
    },
    loadHistory(page = state.questionPage) {
      if (!canQuery() || state.pending || !Number.isSafeInteger(page) || page < 1 || page > 10000) return Promise.resolve();
      set({ history: null, questionPage: page, question: null, source: null });
      return run("history", async (signal, active) => {
        const result = validatePage(await api.listQuestions(options.enterpriseId, page, signal), page, validateSummary);
        if (active()) set({ history: result });
      });
    },
    openQuestion(id: string) {
      if (!canQuery() || state.pending) return Promise.resolve();
      set({ question: null, source: null });
      return run("question", async (signal, active) => {
        const result = validateQuestion(await api.readQuestion(options.enterpriseId, id, signal), id);
        if (active()) set({ question: result });
      });
    },
    citation(evidence: KnowledgeEvidence) {
      const question = state.question;
      if (!canQuery() || state.pending || !question || !question.citations.includes(evidence)) return Promise.resolve();
      set({ source: null });
      return run("citation", async (signal, active) => {
        const result = await validateSource(await api.citation(options.enterpriseId, question.id, evidence.documentId, signal),
          { documentId: evidence.documentId, questionId: question.id, updatedAt: evidence.updatedAt, title: evidence.title, documentCode: evidence.documentCode, excerpt: evidence.excerpt }, signal);
        if (active()) set({ source: result });
      });
    },
  };
  return controller;
}
export type EnterpriseKnowledgeController = ReturnType<typeof createEnterpriseKnowledgeController>;
