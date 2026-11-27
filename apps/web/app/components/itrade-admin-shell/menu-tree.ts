import type { ShellMenuNode } from "./types";

// Presentation safeguards only. The host remains the sole owner of authorization.
export function isShellMenuPath(path: unknown): path is string {
  return typeof path === "string" && /^\/(?!\/)/.test(path)
    && !/[\\\s]/.test(path) && !Array.from(path).some(char => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127)
    && !/%(?:2f|5c|0[0-9a-f]|1[0-9a-f]|7f)/i.test(path);
}

export function shellPagePath(path: string): string {
  const page = path.split(/[?#]/, 1)[0];
  return page.length > 1 ? page.replace(/\/+$/, "") : page;
}

export function prepareShellMenus(menus: ShellMenuNode[]): ShellMenuNode[] {
  const seen = new Set<string>();
  function visit(nodes: unknown, depth: number): ShellMenuNode[] {
    if (!Array.isArray(nodes) || depth > 32) return [];
    const result: ShellMenuNode[] = [];
    for (const input of nodes) {
      if (!input || typeof input !== "object") continue;
      const node = input as Partial<ShellMenuNode>;
      if (typeof node.id !== "string" || !node.id.trim() || seen.has(node.id)
        || typeof node.title !== "string" || !node.title.trim()
        || (node.path !== null && !isShellMenuPath(node.path))) continue;
      seen.add(node.id);
      const children = visit(node.children, depth + 1);
      if (node.path === null && children.length === 0) continue;
      result.push({ id: node.id, title: node.title, path: node.path, children });
    }
    return result;
  }
  return visit(menus, 0);
}

export function shellMenuTrail(menus: ShellMenuNode[], pathname: string): ShellMenuNode[] {
  const currentPath = shellPagePath(pathname);
  for (const node of menus) {
    if (node.path && shellPagePath(node.path) === currentPath) return [node];
    const children = shellMenuTrail(node.children, pathname);
    if (children.length) return [node, ...children];
  }
  return [];
}
