export const CLIENT_WORKSPACE_PERMISSION = Object.freeze({
  contextRead: "workspace.context.read",
  workspaceManage: "workspace.manage",
  memberRead: "workspace.member.read",
  memberManage: "workspace.member.manage",
  roleRead: "workspace.role.read"
} as const);

export const CLIENT_WORKSPACE_PERMISSION_DEFINITIONS = Object.freeze([
  { code: CLIENT_WORKSPACE_PERMISSION.contextRead, name: "Workspace context read" },
  { code: CLIENT_WORKSPACE_PERMISSION.workspaceManage, name: "Workspace settings manage" },
  { code: CLIENT_WORKSPACE_PERMISSION.memberRead, name: "Workspace members read" },
  { code: CLIENT_WORKSPACE_PERMISSION.memberManage, name: "Workspace members manage" },
  { code: CLIENT_WORKSPACE_PERMISSION.roleRead, name: "Workspace roles read" }
] as const);
