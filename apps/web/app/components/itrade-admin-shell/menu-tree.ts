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

/** Layout of the frozen Admin prototype, using only the server's authorized leaves. */
export function groupAuthorizedMenus(menus: ShellMenuNode[]): ShellMenuNode[] {
  const groups = new Map<string, ShellMenuNode[]>(), paths = new Set<string>();
  function group(path: string) {
    if (path.startsWith('/admin/plugins/ai-itrade')) return 'AI-iTrade 业务插件';
    if (path.startsWith('/auth/ai/')) return 'AI 能力中心';
    if (['/auth/overview','/auth/admin-users','/auth/roles','/auth/menus','/auth/audit-logs'].includes(path)) return '权限管理';
    if (path === '/auth/clients') return '业务管理';
    if (['/auth/configuration','/auth/dictionaries','/auth/files','/auth/secrets','/auth/integrations'].includes(path)) return '基础配置';
    if (path === '/auth/plugins') return '扩展管理';
    if (path === '/auth/payments') return '系统插件';
    if (path === '/auth/tasks') return '运行治理';
    return path === '/admin' || path === '/' ? '控制台' : undefined;
  }
  function visit(nodes: ShellMenuNode[]) { for (const node of nodes) {
    // Business leaves live in the plugin's own authorized tabs, not twice in the sidebar.
    if (node.path?.startsWith('/admin/plugins/ai-itrade/')) { visit(node.children); continue; }
    if (node.path && !paths.has(node.path)) { const key=group(node.path);if(key){paths.add(node.path);groups.set(key,[...(groups.get(key)??[]),{...node,children:[]}]);} }
    visit(node.children);
  } }
  visit(menus);
  const remaining=(nodes:ShellMenuNode[]):ShellMenuNode[]=>nodes.flatMap(node=>{const children=remaining(node.children);return node.path&&(group(node.path)||node.path.startsWith('/admin/plugins/ai-itrade/'))?children:node.path||children.length?[{...node,children}]:[];});
  return [...['控制台','权限管理','业务管理','AI 能力中心','基础配置','运行治理','扩展管理','系统插件','AI-iTrade 业务插件'].flatMap(title=>{
    const children=groups.get(title); if(!children?.length)return [];
    return title==='控制台'?children:[{id:'presentation:'+title,title,path:null,children}];
  }),...remaining(menus)];
}
