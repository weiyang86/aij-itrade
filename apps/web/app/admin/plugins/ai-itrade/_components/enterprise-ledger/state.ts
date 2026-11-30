import type { EnterpriseItem, LedgerRequest, MemberItem, Page } from "./types";
import { enterpriseItem, memberItem, pageResult } from "./validate";

export type EnterpriseLedgerState = { directory: Page<EnterpriseItem> | null; directoryLoading: boolean; enterpriseId: string;
  enterprise: EnterpriseItem | null; members: Page<MemberItem> | null; selectionLoading: boolean; error: string | null };
const blank = (): EnterpriseLedgerState => ({ directory: null, directoryLoading: false, enterpriseId: "", enterprise: null, members: null, selectionLoading: false, error: null });
const base = "/admin/plugins/ai-itrade/enterprise-ledger";
const pageQuery = (page: number) => "?" + new URLSearchParams({ page: String(page), pageSize: "20" });
const validPage = (page: number) => Number.isInteger(page) && page > 0 && page <= 1000000;
const statusOf = (error: unknown) => error && typeof error === "object" && "status" in error ? Number(error.status) : 0;

/** Read-only adapter for the ORIGINAL useAdmin.request; no identity storage, download or mutation. */
export function createEnterpriseLedgerStore(request: LedgerRequest, allowed: boolean) {
  let send = request, state = blank(), active = true, epoch = 0, selection = 0;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<EnterpriseLedgerState>) => { state = { ...state, ...patch }; listeners.forEach(listener => listener()); };
  const invalidate = () => { epoch++; selection++; };
  const current = (version: number) => active && version === epoch;
  function fail(error: unknown) {
    invalidate();
    const status = statusOf(error);
    publish({ ...blank(), error: [401, 403, 404].includes(status) ? "会话、企业或授权已变化，请重新验证访问。" : "读取失败，请刷新重试。" });
  }
  async function directory(page = 1) {
    if (!active || !allowed || !validPage(page)) return;
    invalidate(); const version = epoch;
    publish({ ...blank(), directoryLoading: true });
    try {
      const raw = await send<unknown>(base + "/directory" + pageQuery(page));
      if (!current(version)) return;
      const result = pageResult(raw, page, enterpriseItem);
      if (new Set(result.items.map(item => item.id)).size !== result.items.length || new Set(result.items.map(item => item.projectId)).size > 1) throw new Error("Scope mismatch");
      publish({ directory: result, directoryLoading: false });
    } catch (error) { if (current(version)) fail(error); }
  }
  async function choose(id: string, page = 1) {
    if (!active || !allowed || !validPage(page) || !state.directory?.items.some(item => item.id === id)) return;
    const version = epoch, ticket = ++selection, expectedProject = state.directory.items.find(item => item.id === id)!.projectId;
    publish({ enterpriseId: id, enterprise: null, members: null, selectionLoading: true, error: null });
    try {
      // Detail validates the current mapping; the member endpoint independently rechecks it.
      const raw = await send<unknown>(base + "/enterprises/" + encodeURIComponent(id));
      if (!current(version) || ticket !== selection) return;
      const enterprise = enterpriseItem(raw);
      if (enterprise.id !== id || enterprise.projectId !== expectedProject) throw new Error("Scope mismatch");
      const membersRaw = await send<unknown>(base + "/enterprises/" + encodeURIComponent(id) + "/members" + pageQuery(page));
      if (!current(version) || ticket !== selection) return;
      const members = pageResult(membersRaw, page, memberItem);
      if (new Set(members.items.map(item => item.memberId)).size !== members.items.length) throw new Error("Member mismatch");
      publish({ enterprise, members, selectionLoading: false });
    } catch (error) { if (current(version) && ticket === selection) fail(error); }
  }
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    setRequest(value: LedgerRequest) { send = value; },
    start() { active = true; return directory(); },
    dispose() { active = false; invalidate(); state = blank(); listeners.clear(); },
    directory, choose,
    close() { selection++; publish({ enterpriseId: "", enterprise: null, members: null, selectionLoading: false }); },
  };
}
export type EnterpriseLedgerStore = ReturnType<typeof createEnterpriseLedgerStore>;
