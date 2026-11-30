import type { ReviewDecide } from "../campaign-review/campaign-review-api";
import { detail as knowledgeDetail } from "../knowledge-sharing/model";
import type { SharingDecisionInput } from "../knowledge-sharing/types";
import { collection, decisionBlock, failure, marketing, read, rowKey } from "./model";
import type { BusinessReviewApi, ReviewCapabilities, ReviewDetail, ReviewIdentity, ReviewKind, ReviewPage, ReviewRow } from "./types";

export type BusinessReviewState = Readonly<{
  kind: ReviewKind; pages: Readonly<Record<ReviewKind, ReviewPage | null>>; reference: ReviewRow | null; detail: ReviewDetail | null;
  reason: string; decision: "approved" | "returned"; pending: "list" | "detail" | "decision" | null;
  conflict: boolean; uncertain: boolean; received: boolean; denied: boolean; suspended: boolean; error: string | null; notice: string | null;
}>;
type Retry = { reference: ReviewRow; receipt: ReviewDetail | null } & (
  { kind: "marketing"; body: ReviewDecide } | { kind: "knowledge"; body: SharingDecisionInput });
const initial = (kind: ReviewKind): BusinessReviewState => ({ kind, pages: { marketing: null, knowledge: null }, reference: null, detail: null,
  reason: "", decision: "approved", pending: null, conflict: false, uncertain: false, received: false, denied: false, suspended: false, error: null, notice: null });

/** Ephemeral UI lifecycle. Original APIs retain identity, source, decision, CAS and audit authority. */
export function createBusinessReviewController(options: {
  api: BusinessReviewApi; enterpriseId: string; identity: ReviewIdentity; capabilities: ReviewCapabilities; requestKey?: () => string;
}) {
  let state = initial(options.capabilities.marketing?.read === true ? "marketing" : "knowledge");
  let disposed = false, generation = 0, abort: AbortController | null = null, retry: Retry | null = null;
  const listeners = new Set<() => void>();
  const set = (patch: Partial<BusinessReviewState>) => { if (!disposed) { state = { ...state, ...patch }; listeners.forEach(fn => fn()); } };
  const clear = (denied: boolean, message: string | null) => {
    generation++; abort?.abort(); retry = null;
    set({ ...initial(state.kind), denied, error: message });
  };
  const allowed = () => !disposed && !state.denied && !state.suspended && options.capabilities[state.kind]?.read === true;
  const accept = (detail: ReviewDetail) => {
    const p = state.pages[detail.kind];
    set({ detail, reference: detail, conflict: false, uncertain: false, received: false,
      pages: { ...state.pages, [detail.kind]: p ? { ...p, items: p.items.map(row => rowKey(row) === rowKey(detail) ? detail : row) } : null } });
  };
  const sameBinding = (a: ReviewDetail, b: ReviewRow) => a.kind === b.kind && a.value.id === b.value.id && (a.kind === "marketing" && b.kind === "marketing"
    ? a.value.campaignId === b.value.campaignId && a.value.campaignRevision === b.value.campaignRevision && a.value.templateHash === b.value.templateHash
      && a.value.taskId === b.value.taskId && a.value.generationId === b.value.generationId && a.value.sourceTaskRevision === b.value.sourceTaskRevision && a.value.resultRevision === b.value.resultRevision
      && a.value.createdByMemberId === b.value.createdByMemberId && a.value.submittedByMemberId === b.value.submittedByMemberId && a.value.synthetic === b.value.synthetic
      && a.value.submittedAt === b.value.submittedAt
    : a.kind === "knowledge" && b.kind === "knowledge" && a.value.documentId === b.value.documentId && a.value.sourceRevision === b.value.sourceRevision && a.value.sourceDigest === b.value.sourceDigest
      && a.value.authorMemberId === b.value.authorMemberId && a.value.applicantMemberId === b.value.applicantMemberId && a.value.purpose === b.value.purpose
      && a.value.createdAt === b.value.createdAt && a.value.source.title === b.value.source.title && a.value.source.documentCode === b.value.source.documentCode && a.value.source.savedAt === b.value.source.savedAt);
  const matches = (d: ReviewDetail, saved: Retry) => sameBinding(d, saved.reference) && (saved.kind === "marketing" && d.kind === "marketing"
    ? d.value.status === saved.body.decision && d.value.decision?.reason === saved.body.reason && d.value.decision.reviewerMemberId === options.identity.memberId
    : saved.kind === "knowledge" && d.kind === "knowledge" && d.value.status === (saved.body.decision === "approve" ? "approved" : "returned")
      && d.value.decision?.reason === saved.body.reason && d.value.decision.reviewerMemberId === options.identity.memberId);

  async function run(kind: NonNullable<BusinessReviewState["pending"]>, operation: (signal: AbortSignal, active: () => boolean) => Promise<void>) {
    if (!allowed() || state.pending) return;
    const own = ++generation; abort = new AbortController();
    const active = () => !disposed && own === generation;
    set({ pending: kind, error: null, notice: null });
    try { await operation(abort.signal, active); }
    catch (error) {
      if (!active()) return;
      const f = failure(error);
      if (f.denied || f.stale) { clear(f.denied, f.denied ? f.message : null); if (f.stale) set({ suspended: true }); }
      else if (f.cancelled) set({ uncertain: !!retry, received: !!retry?.receipt, notice: "请求已取消，审核意见已保留。" });
      else {
        if ([400, 404, 409, 410].includes(f.code)) retry = null;
        const unavailable = [404, 410].includes(f.code);
        set({ error: f.message, conflict: f.code === 409 || state.conflict,
          detail: unavailable || f.code === 409 ? null : state.detail,
          pages: unavailable ? { ...state.pages, [state.kind]: null } : state.pages,
          uncertain: !!retry, received: !!retry?.receipt });
      }
    } finally { if (active()) set({ pending: null }); }
  }

  async function reread(saved: Retry, signal: AbortSignal, active: () => boolean) {
    const latest = await read(options.api, saved.reference, options.enterpriseId, signal);
    if (!active()) return;
    if (!matches(latest, saved)) {
      // An uncertain transport may have failed before commit. Never silently send a new decision.
      if (latest.value.status === "pending" && !saved.receipt && sameBinding(latest, saved.reference)) {
        accept(latest); set({ uncertain: true, received: false, notice: "原记录仍待审核。意见与原请求已冻结，可明确使用原请求重试。" }); return;
      }
      retry = null; accept(latest); set({ conflict: true, notice: "原记录已变化，当前决定与原请求不一致。请核对最新记录。" }); return;
    }
    const before = saved.receipt?.value.decision, after = latest.value.decision;
    if (before && (!after || before.decision !== after.decision || before.reason !== after.reason || before.reviewerMemberId !== after.reviewerMemberId
      || before.decidedAt !== after.decidedAt)) throw new Error("Immutable decision reread mismatch");
    retry = null; accept(latest); set({ notice: "已保存并重读同一原审核决定；发布由原业务独立处理。" });
  }

  const c = {
    getSnapshot: () => state,
    subscribe(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; },
    dispose() { clear(false, null); disposed = true; listeners.clear(); },
    start() { if (disposed) { disposed = false; generation++; } return c.load(); },
    cancel() { generation++; abort?.abort(); set({ pending: null, uncertain: !!retry, received: !!retry?.receipt, notice: "请求已取消，审核意见已保留。" }); },
    suspend() { clear(false, null); set({ suspended: true }); },
    resume() { if (!disposed && !state.denied) { set({ suspended: false }); return c.load(); } return Promise.resolve(); },
    editReason(reason: string) { if (allowed() && !state.pending && !state.uncertain && !decisionBlock(state.detail, options.capabilities[state.kind], options.identity.memberId)) set({ reason }); },
    chooseDecision(decision: "approved" | "returned") {
      if (["approved", "returned"].includes(decision) && allowed() && !state.pending && !state.uncertain
        && !decisionBlock(state.detail, options.capabilities[state.kind], options.identity.memberId)) set({ decision });
    },
    selectKind(kind: ReviewKind) {
      if (kind === state.kind || !["marketing", "knowledge"].includes(kind) || disposed || state.denied || state.suspended || state.pending || state.uncertain) return Promise.resolve();
      retry = null; set({ kind, detail: null, reference: null, reason: "", decision: "approved", conflict: false, error: null, notice: null });
      return options.capabilities[kind]?.read === true ? c.load(state.pages[kind]?.page ?? 1) : Promise.resolve();
    },
    load(n = state.pages[state.kind]?.page ?? 1) {
      if (!Number.isSafeInteger(n) || n < 1 || n > (state.kind === "marketing" ? 1000000 : 10000) || state.uncertain) return Promise.resolve();
      const kind = state.kind;
      return run("list", async (signal, active) => {
        // Refresh reauthorizes collection; it never keeps an old private detail visible.
        set({ detail: null });
        const result = await collection(options.api, kind, options.enterpriseId, n, signal);
        if (active()) set({ pages: { ...state.pages, [kind]: result } });
      });
    },
    open(reference: ReviewRow = state.reference!) {
      if (!reference || reference.kind !== state.kind || state.uncertain && rowKey(reference) !== rowKey(state.reference!)) return Promise.resolve();
      return run("detail", async (signal, active) => {
        const changed = !state.reference || rowKey(state.reference) !== rowKey(reference);
        set({ detail: null, reference, ...(changed ? { reason: "", decision: "approved" as const, conflict: false } : {}) });
        if (retry) { await reread(retry, signal, active); return; }
        const latest = await read(options.api, reference, options.enterpriseId, signal);
        if (active()) { accept(latest); set({ notice: "已重读原记录与准确保存版本，当前审核意见已保留。" }); }
      });
    },
    decide() {
      const d = state.detail;
      if (!d || state.conflict || !allowed() || state.pending || decisionBlock(d, options.capabilities[state.kind], options.identity.memberId)) return Promise.resolve();
      const max = state.kind === "marketing" ? 2000 : 1000;
      if (!retry && (!state.reason.trim() || state.reason.trim().length > max)) return Promise.resolve();
      if (!retry) retry = d.kind === "marketing" ? { kind: "marketing", reference: d, receipt: null, body: {
        enterpriseId: options.enterpriseId, campaignId: d.value.campaignId, expectedRevision: d.value.campaignRevision, expectedDecisionRevision: d.value.decisionRevision,
        decision: state.decision, reason: state.reason.trim(), idempotencyKey: (options.requestKey ?? (() => crypto.randomUUID()))(),
      } } : { kind: "knowledge", reference: d, receipt: null, body: { enterpriseId: options.enterpriseId, expectedRevision: d.value.revision,
        decision: state.decision === "approved" ? "approve" : "return", reason: state.reason.trim() } };
      const saved = retry;
      return run("decision", async (signal, active) => {
        if (saved.receipt) { await reread(saved, signal, active); return; }
        const result: ReviewDetail = saved.kind === "marketing" ? { kind: "marketing", value: await marketing(
          await options.api.marketing.decide(saved.reference.value.id, saved.body, signal), options.enterpriseId, signal, saved.reference.value.id,
          saved.body.campaignId) } : { kind: "knowledge", value: await knowledgeDetail(
          await options.api.knowledge.decide(saved.reference.value.id, saved.body, signal), options.enterpriseId, saved.reference.value.id, signal) };
        if (!active()) return;
        if (!matches(result, saved)) throw new Error("Original decision response mismatch");
        saved.receipt = result; set({ received: true, uncertain: true, detail: null });
        await reread(saved, signal, active);
      });
    },
  };
  return c;
}
export type BusinessReviewController = ReturnType<typeof createBusinessReviewController>;
