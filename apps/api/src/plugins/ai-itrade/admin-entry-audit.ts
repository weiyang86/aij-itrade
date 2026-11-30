import { ITRADE_ADMIN_PERMISSIONS, type ITradeAdminAction, type ITradeAdminPermission } from "./admin-access";
export const ITRADE_ADMIN_LEDGER_ENTRY = "itrade:admin-ledger-entry";
export type AdminEntryAudit = Readonly<{ kind: "marketing" | "trade" | "campaign" | "lead"; permission: ITradeAdminPermission; action: ITradeAdminAction }>;
const routes = new WeakMap<object, AdminEntryAudit>();
/** Server handler metadata only; request fields cannot choose an action/permission. */
export function rememberAdminEntry(request: object, input: unknown) {
  if (!input || typeof input !== "object" || !("kind" in input) || !("permission" in input) || !("action" in input)) return;
  const { kind, permission, action } = input;
  if ((kind !== "marketing" && kind !== "trade" && kind !== "campaign" && kind !== "lead") || permission !== ITRADE_ADMIN_PERMISSIONS[kind] || typeof action !== "string") return;
  const verbs: Readonly<Record<string, ITradeAdminAction>> = { directory: "directory", list: "list", read: "detail", detail: "detail", audit: "audit-read", "audit-read": "audit-read" };
  const normalized = verbs[action.replace(`admin-ledger.${kind}.`, "")];
  if (normalized) routes.set(request, Object.freeze({ kind, permission: ITRADE_ADMIN_PERMISSIONS[kind], action: normalized }));
}
export const adminEntryAudit = (request: object) => routes.get(request);
