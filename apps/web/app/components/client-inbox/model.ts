import type { InboxApi, InboxFilter, InboxMessage, InboxPage, InboxState, InboxSummary } from "./types";

const base = "/client/notifications/in-app";
const uuid = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
const invalid = (): never => { throw Error("Invalid notification response"); };
function object(v: unknown, allowed: readonly string[]) {
  if (!v || typeof v !== "object" || Array.isArray(v) || Object.keys(v).some(k => !allowed.includes(k))) return invalid();
  return v as Record<string, unknown>;
}
function date(v: unknown): string {
  if (typeof v !== "string" || v.length > 40 || !/^\d{4}-\d{2}-\d{2}T/.test(v) || !Number.isFinite(Date.parse(v))) return invalid();
  return v;
}
function summary(v: unknown, detail = false): InboxSummary {
  const r = object(v, ["id", "title", "createdAt", "readAt", ...(detail ? ["body"] : [])]);
  if (!uuid(r.id) || typeof r.title !== "string" || !r.title.trim() || r.title.length > 500) return invalid();
  return { id: r.id, title: r.title, createdAt: date(r.createdAt), readAt: r.readAt === null ? null : date(r.readAt) };
}
export function parseInboxMessage(v: unknown): InboxMessage {
  const s = summary(v, true), r = v as Record<string, unknown>;
  if (typeof r.body !== "string" || !r.body.trim() || r.body.length > 100_000) return invalid();
  return { ...s, body: r.body };
}
export function parseInboxPage(v: unknown, page: number, pageSize: number): InboxPage {
  const r = object(v, ["items", "total", "page", "pageSize"]);
  if (!Array.isArray(r.items) || r.items.length > pageSize || r.page !== page || r.pageSize !== pageSize ||
      typeof r.total !== "number" || !Number.isSafeInteger(r.total) || r.total < r.items.length || r.total < 0) return invalid();
  const items = r.items.map(row => summary(row));
  if (new Set(items.map(row => row.id)).size !== items.length) return invalid();
  return { items, total: r.total, page, pageSize };
}
const initial = (): InboxState => ({ items: [], total: 0, page: 1, pageSize: 20, filter: "all", initialized: false,
  loading: false, opening: false, marking: false, selected: null, error: "" });
type Lane = "list" | "open" | "read";

/** A model belongs to one identity/session. Disposing fences even APIs ignoring abort. */
export class InboxModel {
  private state = initial();
  private listeners = new Set<() => void>();
  private live = false;
  private requests = new Map<Lane, AbortController>();
  constructor(private readonly api: InboxApi, readonly readOnly = false, private readonly sessionExpired?: () => void) {}
  getSnapshot = (): InboxState => this.state;
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  private update(change: Partial<InboxState>) {
    if (!this.live) return;
    this.state = { ...this.state, ...change }; this.listeners.forEach(fn => fn());
  }
  activate() { this.live = true; void this.load(); }
  dispose() { this.live = false; this.cancelAll(); this.state = initial(); }
  private cancelAll() { this.requests.forEach(controller => controller.abort()); this.requests.clear(); }
  private request(lane: Lane) {
    this.requests.get(lane)?.abort();
    const controller = new AbortController(); this.requests.set(lane, controller);
    // Preserve host cancellation and a bounded request without turning an abort into 401.
    return { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8000)]),
      current: () => this.live && !controller.signal.aborted && this.requests.get(lane) === controller };
  }
  private failure(error: unknown) {
    const status = error && typeof error === "object" && "status" in error ? error.status : 0;
    if (status === 401) {
      this.cancelAll(); this.update({ ...initial(), initialized: true, error: "登录已失效，请重新登录后查看消息。" });
      try { this.sessionExpired?.(); } catch { /* Host callback cannot turn a settled failure into an unhandled rejection. */ }
      return;
    }
    if (status === 403 || status === 404) {
      this.cancelAll(); this.update({ items: [], total: 0, selected: null, loading: false, opening: false, marking: false,
        initialized: true, error: "消息不可用或当前账号无权访问，请刷新后重试。" }); return;
    }
    this.update({ error: "暂时无法加载消息，请重试。" });
  }
  async load(filter: InboxFilter = this.state.filter, page = this.state.page, preserveDetail = false): Promise<void> {
    if (!this.live || !["all", "unread", "read"].includes(filter) || !Number.isSafeInteger(page) || page < 1 || page > 100_000) return;
    if (!preserveDetail) {
      this.requests.get("open")?.abort(); this.requests.get("read")?.abort();
      this.update({ selected: null, opening: false, marking: false });
    }
    const r = this.request("list"), pageSize = this.state.pageSize;
    this.update({ loading: true, error: "", filter, page, items: [], total: 0 });
    try {
      const data = await this.api(`${base}?page=${page}&pageSize=${pageSize}&filter=${filter}`, { method: "GET", signal: r.signal, cache: "no-store" });
      if (!r.current()) return;
      const parsed = parseInboxPage(data, page, pageSize);
      this.update({ items: parsed.items, total: parsed.total, initialized: true });
    } catch (error) { if (r.current()) this.failure(r.signal.aborted ? undefined : error); }
    finally { if (r.current()) this.update({ loading: false, initialized: true }); }
  }
  async open(id: string): Promise<void> {
    if (!this.live || this.state.marking || !uuid(id) || !this.state.items.some(row => row.id === id)) return;
    const r = this.request("open");
    this.update({ selected: null, opening: true, error: "" });
    try {
      const data = await this.api(`${base}/${id}`, { method: "GET", signal: r.signal, cache: "no-store" });
      if (!r.current()) return;
      const message = parseInboxMessage(data);
      if (message.id !== id) return invalid();
      this.update({ selected: message });
    } catch (error) { if (r.current()) this.failure(r.signal.aborted ? undefined : error); }
    finally { if (r.current()) this.update({ opening: false }); }
  }
  close() { if (this.state.marking) return; this.requests.get("open")?.abort(); this.update({ selected: null, opening: false }); }
  async markRead(): Promise<void> {
    const selected = this.state.selected;
    if (!this.live || this.readOnly || this.state.marking || !selected || selected.readAt !== null) return;
    const r = this.request("read"); this.update({ marking: true, error: "" });
    try {
      const data = object(await this.api(`${base}/${selected.id}/read`, { method: "PATCH", body: "{}", signal: r.signal, cache: "no-store" }), ["id", "readAt"]);
      if (!r.current()) return;
      if (data.id !== selected.id) return invalid();
      this.update({ selected: { ...selected, readAt: date(data.readAt) } });
      await this.load(this.state.filter, this.state.page, true);
    } catch (error) { if (r.current()) this.failure(r.signal.aborted ? undefined : error); }
    finally { if (r.current()) this.update({ marking: false }); }
  }
}
