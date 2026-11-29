import type { Enterprise, LedgerKind, LedgerRecord, LedgerRequest, Page } from "../business-ledger/types";
import type { LedgerTarget } from "./types";

export const kinds = ["marketing", "trade"] as const;
type Directory = { enterprises: Enterprise[]; status: "loading" | "ready" | "unavailable"; reason: string | null };
type Count = { value: number | null; status: "loading" | "ready" | "unavailable"; reason: string | null };
export type OverviewState = {
  enterpriseId: string;
  directories: Record<LedgerKind, Directory>;
  counts: Record<LedgerKind, Count>;
  loading: boolean;
};
const unavailable = (reason: string): Count => ({ value: null, status: "unavailable", reason });
const path = (kind: LedgerKind) => `/plugins/ai-itrade/admin/ledger/${kind}`;
const statusOf = (error: unknown) => error && typeof error === "object"
  ? (error as { status?: number; statusCode?: number }).status ?? (error as { statusCode?: number }).statusCode : undefined;
const reasonOf = (error: unknown) => [401, 403].includes(statusOf(error) ?? 0) ? "会话或该功能授权已变化，请重新验证访问。"
  : [404, 503].includes(statusOf(error) ?? 0) ? "该功能暂未接入或暂不可用。" : "读取失败，请重新验证访问。";

/** Uses only each original Admin ledger's directory and server total; never grants access from the selector union. */
export function createAdminEnterpriseOverviewStore(request: LedgerRequest, input: readonly LedgerKind[]) {
  const allowedKinds = kinds.filter(kind => input.includes(kind));
  const blank = (): OverviewState => ({ enterpriseId: "", loading: false,
    directories: { marketing: { enterprises: [], status: "unavailable", reason: "当前账号没有营销台账权限。" },
      trade: { enterprises: [], status: "unavailable", reason: "当前账号没有贸易台账权限。" } },
    counts: { marketing: unavailable("请选择有权企业。"), trade: unavailable("请选择有权企业。") } });
  let state = blank(), active = true, directoryTicket = 0, countTicket = 0, notifyDenied: (() => void) | undefined;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<OverviewState>) => { state = { ...state, ...patch }; listeners.forEach(listener => listener()); };
  const validDirectory = (ticket: number) => active && ticket === directoryTicket;
  const validCount = (directory: number, ticket: number) => validDirectory(directory) && ticket === countTicket;
  function denied(error: unknown) {
    if (![401, 403].includes(statusOf(error) ?? 0)) return;
    // Notification cannot alter the scope or turn a rejected response into success.
    try { notifyDenied?.(); } catch { /* Host notifications do not own access. */ }
  }
  function clearSession(error: unknown) {
    directoryTicket++; countTicket++;
    const empty = blank();
    for (const kind of allowedKinds) empty.directories[kind].reason = reasonOf(error);
    for (const kind of kinds) empty.counts[kind] = unavailable(reasonOf(error));
    publish(empty); denied(error);
  }
  async function selectEnterprise(enterpriseId: string) {
    if (!active || !kinds.some(kind => state.directories[kind].status === "ready"
      && state.directories[kind].enterprises.some(row => row.id === enterpriseId))) return;
    const directory = directoryTicket, ticket = ++countTicket;
    const counts = {} as Record<LedgerKind, Count>;
    for (const kind of kinds) {
      const own = state.directories[kind];
      counts[kind] = own.status === "ready" && own.enterprises.some(row => row.id === enterpriseId)
        ? { value: null, status: "loading", reason: null }
        : unavailable(own.reason ?? "该企业不在此功能的授权目录中。");
    }
    publish({ enterpriseId, counts }); // Clear both old values before starting any new request.
    await Promise.all(allowedKinds.map(async kind => {
      if (counts[kind].status !== "loading") return;
      try {
        const query = new URLSearchParams({ enterpriseId, page: "1", pageSize: "1" });
        const page = await request<Page<LedgerRecord>>(path(kind) + "?" + query);
        if (!validCount(directory, ticket)) return;
        if (!Array.isArray(page.items) || !Number.isSafeInteger(page.total) || page.total < 0 || page.page !== 1 || page.pageSize !== 1
          || page.items.length > 1 || page.items.some(row => row.enterpriseId !== enterpriseId)
          || (page.total === 0) !== (page.items.length === 0)) throw new Error("Invalid ledger total");
        publish({ counts: { ...state.counts, [kind]: { value: page.total, status: "ready", reason: null } } });
      } catch (error) {
        if (!validCount(directory, ticket)) return;
        if (statusOf(error) === 401) { clearSession(error); return; }
        const directories = { ...state.directories };
        if (statusOf(error) === 403) directories[kind] = { enterprises: [], status: "unavailable", reason: reasonOf(error) };
        publish({ directories, counts: { ...state.counts, [kind]: unavailable(reasonOf(error)) } });
        denied(error);
      }
    }));
  }
  async function refresh() {
    if (!active) return;
    const ticket = ++directoryTicket; countTicket++;
    const empty = blank(); empty.loading = allowedKinds.length > 0;
    for (const kind of allowedKinds) empty.directories[kind] = { enterprises: [], status: "loading", reason: null };
    publish(empty);
    await Promise.all(allowedKinds.map(async kind => {
      try {
        const result = await request<{ projectId: string; enterprises: Enterprise[] }>(path(kind) + "/enterprises");
        if (!validDirectory(ticket)) return;
        if (!Array.isArray(result.enterprises) || result.enterprises.some(row => !row || !/^[A-Za-z0-9_-]{1,128}$/.test(row.id)
          || typeof row.name !== "string" || typeof row.synthetic !== "boolean")) throw new Error("Invalid directory");
        publish({ directories: { ...state.directories, [kind]: { enterprises: result.enterprises, status: "ready", reason: null } } });
      } catch (error) {
        if (!validDirectory(ticket)) return;
        if (statusOf(error) === 401) { clearSession(error); return; }
        publish({ directories: { ...state.directories, [kind]: { enterprises: [], status: "unavailable", reason: reasonOf(error) } } });
        denied(error);
      }
    }));
    if (!validDirectory(ticket)) return;
    publish({ loading: false });
    const first = kinds.flatMap(kind => state.directories[kind].enterprises)[0];
    if (first) await selectEnterprise(first.id);
    else publish({ counts: Object.fromEntries(kinds.map(kind => [kind,
      unavailable(state.directories[kind].reason ?? "暂无明确授权的企业。")])) as Record<LedgerKind, Count> });
  }
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    setOnDenied(callback?: () => void) { notifyDenied = callback; },
    start() { active = true; return refresh(); },
    refresh, selectEnterprise,
    target(kind: LedgerKind): LedgerTarget | null {
      return active && state.counts[kind].status === "ready" && state.directories[kind].status === "ready"
        && state.directories[kind].enterprises.some(row => row.id === state.enterpriseId) ? { kind, enterpriseId: state.enterpriseId } : null;
    },
    dispose() { active = false; directoryTicket++; countTicket++; listeners.clear(); },
  };
}
export type AdminEnterpriseOverviewStore = ReturnType<typeof createAdminEnterpriseOverviewStore>;
