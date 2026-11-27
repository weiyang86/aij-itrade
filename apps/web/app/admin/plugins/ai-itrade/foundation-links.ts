import type { OverviewActionId } from "../../../ai-itrade/_components/admin-overview";

type Menu = { path: string | null; children: readonly Menu[] };
const targets: readonly { id: OverviewActionId; href: string; permission: string }[] = [
  { id: "base-accounts", href: "/auth/admin-users", permission: "admin.user.manage" },
  { id: "base-roles", href: "/auth/roles", permission: "admin.role.manage" },
  { id: "base-clients", href: "/auth/clients", permission: "admin.client.read" },
  { id: "base-dictionaries", href: "/auth/dictionaries", permission: "admin.dict.read" },
  { id: "base-configuration", href: "/auth/configuration", permission: "admin.config.manage" },
  { id: "base-logs", href: "/auth/audit-logs", permission: "admin.log.read" },
  { id: "base-files", href: "/auth/files", permission: "admin.file.read" },
];

/** Presentation links require both current backend menu and permission snapshots. */
export function authorizedFoundationLinks(menus: readonly Menu[], permissions: readonly string[]) {
  const paths = new Set<string>();
  const seen = new Set<Menu>();
  function visit(nodes: readonly Menu[], depth: number) {
    if (depth > 32) return;
    for (const node of nodes) {
      if (seen.has(node)) continue;
      seen.add(node);
      if (node.path) paths.add(node.path);
      visit(node.children, depth + 1);
    }
  }
  visit(menus, 0);
  return targets.filter(target => paths.has(target.href) && permissions.includes(target.permission));
}
