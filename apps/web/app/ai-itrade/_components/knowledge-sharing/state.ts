import * as validate from "./model";
import type { KnowledgeSharingApi, KnowledgeSharingProps, SharingCitation, SharingPage, SharingPublishedItem, SharingPublishedSource, SharingRequest, SharingRequestDetail, SharingSearch, SharingSourceMetadata } from "./types";

export type KnowledgeSharingState = Readonly<{
  sources: SharingPage<SharingSourceMetadata> | null; sourcePage: number; selected: SharingSourceMetadata | null; purpose: string;
  requests: SharingPage<SharingRequest> | null; queue: "mine" | "review"; requestPage: number;
  detail: SharingRequestDetail | null; requestId: string | null; reason: string; withdrawalReason: string;
  published: SharingPage<SharingPublishedItem> | null; query: string; searchedQuery: string; search: SharingSearch | null;
  source: SharingPublishedSource | null; citation: SharingCitation | null; publication: SharingPublishedItem | null;
  pending: string | null; error: string; notice: string; denied: boolean; suspended: boolean;
}>;
const initial = (): KnowledgeSharingState => ({ sources: null, sourcePage: 1, selected: null, purpose: "", requests: null, queue: "mine", requestPage: 1,
  detail: null, requestId: null, reason: "", withdrawalReason: "", published: null, query: "", searchedQuery: "", search: null, source: null, citation: null, publication: null,
  pending: null, error: "", notice: "", denied: false, suspended: false });
const recordsCleared = { sources: null, selected: null, requests: null, detail: null, published: null, search: null, source: null, citation: null, publication: null };
const mutations = new Set(["apply", "decision", "publish", "withdraw"]);

/** Ephemeral UI state only. Every call still requires the original owners' live authorization. */
export function createKnowledgeSharingController(options: {
  api: KnowledgeSharingApi | null; enterpriseId: string; memberId: string; permissions: KnowledgeSharingProps["permissions"]; preferReview?: boolean; requestKey?: () => string;
}) {
  let state = initial(), epoch = 0, lifecycle = 0, disposed = false, abort: AbortController | null = null;
  const api = options.api, permissions = { ...options.permissions }, listeners = new Set<VoidFunction>(), keys = new Map<string, string>();
  const set = (patch: Partial<KnowledgeSharingState>) => { state = { ...state, ...patch }; listeners.forEach(listener => listener()); };
  const cancel = () => { epoch++; abort?.abort(); abort = null; };
  const connected = () => !!api && !disposed && !state.denied && !state.suspended && permissions.view && !!options.memberId;
  const canManage = () => connected() && permissions.manage;
  const canApply = () => canManage() && permissions.operate;
  const canReview = () => connected() && permissions.operate && permissions.review;
  const canPublish = () => canManage() && permissions.operate && permissions.publish;
  const canQuery = () => connected() && permissions.query;
  const writing = () => !!state.pending && mutations.has(state.pending);
  const keyFor = (parts: unknown[]) => {
    const binding = JSON.stringify([options.enterpriseId, ...parts]);
    let key = keys.get(binding);
    if (!key) { key = (options.requestKey ?? (() => crypto.randomUUID()))(); keys.set(binding, key); }
    return key;
  };
  async function run(kind: string, operation: (signal: AbortSignal, active: () => boolean) => Promise<void>) {
    if (!connected() || writing()) return;
    cancel(); const ticket = epoch; abort = new AbortController();
    const signal = abort.signal, active = () => !disposed && ticket === epoch;
    set({ pending: kind, error: "", notice: "" });
    try { await operation(signal, active); }
    catch (error) {
      if (!active()) return;
      const f = validate.failure(error);
      if (f.denied) { cancel(); keys.clear(); set({ ...initial(), denied: true, error: f.message }); }
      else if (f.cancelled) {
        // A client cancellation is not a server 401. Keep unsubmitted human input.
        set({ ...recordsCleared, suspended: true, notice: "读取已取消，输入已保留。请重新加载当前企业资料。" });
      } else set({ error: f.message, ...([404, 409, 410].includes(f.status) ? recordsCleared : {}) });
    } finally { if (active()) { abort = null; set({ pending: null }); } }
  }
  const controller = {
    getSnapshot: () => state,
    subscribe(listener: VoidFunction) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    async start() {
      disposed = false; const started = ++lifecycle;
      if (canManage()) {
        const expected = epoch + 1; await controller.loadSources(1);
        if (epoch !== expected || state.error) return; // A newer interaction or visible failure takes over initialization.
      }
      if (started !== lifecycle || !connected()) return;
      if (canManage() || canReview()) {
        const expected = epoch + 1; await controller.loadRequests(canReview() && (options.preferReview || !canManage()) ? "review" : "mine", 1);
        if (epoch !== expected || state.error) return;
      }
      if (started === lifecycle && canQuery()) await controller.loadPublished();
    },
    dispose() { disposed = true; lifecycle++; cancel(); keys.clear(); set(initial()); },
    clearPrivate() {
      lifecycle++; cancel(); set({ ...recordsCleared, pending: null, suspended: true, notice: "资料已收起，输入已保留。重新加载会再次核验当前发布状态。", error: "" });
    },
    resume() {
      if (disposed || state.denied) return Promise.resolve();
      set({ suspended: false, notice: "" }); return controller.start();
    },
    loadSources(n = state.sourcePage) {
      if (!canManage() || writing() || !Number.isSafeInteger(n) || n < 1) return Promise.resolve();
      set({ sources: null, selected: null, sourcePage: n });
      return run("sources", async (signal, active) => {
        const result = validate.page(await api!.sources(options.enterpriseId, n, signal), n, raw => {
          const source = validate.metadata(raw);
          if (source.authorMemberId !== options.memberId) throw new Error("Unexpected source owner");
          return source;
        }, row => row.documentId);
        if (active()) set({ sources: result });
      });
    },
    selectSource(documentId: string) {
      if (!canApply() || writing()) return;
      const selected = state.sources?.items.find(item => item.documentId === documentId);
      if (selected) { cancel(); set({ selected, pending: null, error: "", notice: "" }); }
    },
    setPurpose(purpose: string) { if (canApply() && !writing()) set({ purpose }); },
    apply() {
      const selected = state.selected, purpose = state.purpose.trim();
      if (!canApply() || !selected || !purpose || state.pending) return Promise.resolve();
      return run("apply", async (signal, active) => {
        const result = await validate.detail(await api!.apply({ enterpriseId: options.enterpriseId, documentId: selected.documentId,
          sourceRevision: selected.sourceRevision, purpose, idempotencyKey: keyFor(["apply", selected.documentId, selected.sourceRevision, purpose]) }, signal), options.enterpriseId, undefined, signal);
        if (result.documentId !== selected.documentId || result.sourceRevision !== selected.sourceRevision || result.sourceDigest !== selected.sourceDigest
          || result.applicantMemberId !== options.memberId || result.purpose !== purpose) throw new Error("Unexpected apply binding");
        if (active()) set({ detail: result, requestId: result.id, requests: null, reason: "", withdrawalReason: "",
          notice: "申请已由服务器保存。批准与发布分别进行；当前是否可检索请查看发布状态。" });
      });
    },
    loadRequests(queue = state.queue, n = state.requestPage) {
      if (!(queue === "mine" ? canManage() : canReview()) || writing() || !Number.isSafeInteger(n) || n < 1) return Promise.resolve();
      set({ requests: null, queue, requestPage: n });
      return run("requests", async (signal, active) => {
        const result = validate.page(await api!.requests(options.enterpriseId, queue, n, signal), n, raw => {
          const item = validate.request(raw, options.enterpriseId);
          if (queue === "mine" && item.applicantMemberId !== options.memberId) throw new Error("Unexpected applicant");
          return item;
        }, row => row.id);
        if (active()) set({ requests: result });
      });
    },
    openRequest(id = state.requestId) {
      if (!connected() || !(canManage() || canReview()) || writing() || !id) return Promise.resolve();
      const changed = state.requestId !== id;
      set({ detail: null, requestId: id, source: null, citation: null, publication: null, ...(changed ? { reason: "", withdrawalReason: "" } : {}) });
      return run("detail", async (signal, active) => {
        const result = await validate.detail(await api!.read(options.enterpriseId, id, signal), options.enterpriseId, id, signal);
        if (active()) set({ detail: result });
      });
    },
    closeRequest() { if (!writing()) { cancel(); set({ detail: null, requestId: null, pending: null }); } },
    setReason(reason: string) { if (canReview() && !writing()) set({ reason }); },
    setWithdrawalReason(withdrawalReason: string) { if (canPublish() && !writing()) set({ withdrawalReason }); },
    decide(decision: "approve" | "return") {
      const d = state.detail, reason = state.reason.trim();
      if (!canReview() || !d || d.status !== "pending" || state.pending || d.authorMemberId === options.memberId || d.applicantMemberId === options.memberId
        || decision === "return" && !reason) return Promise.resolve();
      return run("decision", async (signal, active) => {
        const result = await validate.detail(await api!.decide(d.id, { enterpriseId: options.enterpriseId, expectedRevision: d.revision, decision, reason }, signal), options.enterpriseId, d.id, signal);
        if (result.status !== (decision === "approve" ? "approved" : "returned") || result.decision?.reviewerMemberId !== options.memberId) throw new Error("Unexpected decision result");
        if (active()) set({ detail: result, requests: null, search: null, source: null, citation: null, publication: null,
          notice: decision === "approve" ? "审核已批准，尚未发布。需有发布权限的成员单独发布。" : "申请已退回，不可检索。" });
      });
    },
    publish() {
      const d = state.detail;
      if (!canPublish() || !d || d.status !== "approved" || d.publication || state.pending) return Promise.resolve();
      return run("publish", async (signal, active) => {
        const result = await validate.detail(await api!.publish(d.id, { enterpriseId: options.enterpriseId, expectedRevision: d.revision,
          idempotencyKey: keyFor(["publish", d.id, d.revision]) }, signal), options.enterpriseId, d.id, signal);
        if (result.publication?.status !== "published" || !result.publication.current || result.publication.publishedByMemberId !== options.memberId) throw new Error("Unexpected publication result");
        if (active()) set({ detail: result, requests: null, published: null, search: null, source: null, citation: null, publication: null,
          notice: "发布已成功，该准确版本当前可供本企业有查询权限的成员检索。私有草稿的后续修改不会同步到此版本。" });
      });
    },
    withdraw() {
      const d = state.detail, reason = state.withdrawalReason.trim();
      if (!canPublish() || !d || d.publication?.status !== "published" || !d.publication.current || !reason || state.pending) return Promise.resolve();
      return run("withdraw", async (signal, active) => {
        const result = await validate.detail(await api!.withdraw(d.id, { enterpriseId: options.enterpriseId, expectedRevision: d.revision, reason,
          idempotencyKey: keyFor(["withdraw", d.id, d.revision, reason]) }, signal), options.enterpriseId, d.id, signal);
        if (result.publication?.status !== "withdrawn" || result.publication.current || result.publication.withdrawnByMemberId !== options.memberId) throw new Error("Unexpected withdrawal result");
        if (active()) set({ detail: result, requests: null, published: null, search: null, source: null, citation: null, publication: null,
          notice: "已撤回。旧检索结果和已打开来源已收起；再次访问须重新核验。" });
      });
    },
    loadPublished(page = 1) {
      if (!canQuery() || writing() || !Number.isSafeInteger(page) || page < 1) return Promise.resolve();
      set({ published: null, search: null, source: null, citation: null, publication: null });
      return run("published", async (signal, active) => {
        const result = validate.published(await api!.published(options.enterpriseId, page, signal), options.enterpriseId, page);
        if (active()) set({ published: result });
      });
    },
    setQuery(query: string) {
      if (!canQuery() || writing()) return;
      cancel(); set({ query, searchedQuery: "", search: null, source: null, citation: null, publication: null, pending: null });
    },
    search() {
      const query = state.query.trim();
      if (!canQuery() || !query || writing()) return Promise.resolve();
      set({ search: null, source: null, citation: null, publication: null });
      return run("query", async (signal, active) => {
        const result = validate.search(await api!.query(options.enterpriseId, query, signal));
        if (active()) set({ search: result, searchedQuery: query });
      });
    },
    openSource(citation: SharingCitation) {
      if (!canQuery() || writing() || !state.search?.citations.includes(citation)) return Promise.resolve();
      const query = state.searchedQuery;
      set({ source: null, citation, publication: null });
      return run("source", async (signal, active) => {
        const result = await validate.source(await api!.source(options.enterpriseId, citation.publicationId, query, signal), citation, signal);
        if (active()) set({ source: result });
      });
    },
    openPublication(publication: SharingPublishedItem) {
      if (!canQuery() || writing() || !state.published?.items.includes(publication)) return Promise.resolve();
      set({ source: null, citation: null, publication });
      return run("source", async (signal, active) => {
        const result = await validate.publishedSource(
          await api!.source(options.enterpriseId, publication.id, publication.source.documentCode || publication.source.title, signal),
          publication, signal);
        if (active()) set({ source: result });
      });
    },
    closeSource() { if (!writing()) { cancel(); set({ source: null, citation: null, publication: null, pending: null }); } },
  };
  return controller;
}
export type KnowledgeSharingController = ReturnType<typeof createKnowledgeSharingController>;
