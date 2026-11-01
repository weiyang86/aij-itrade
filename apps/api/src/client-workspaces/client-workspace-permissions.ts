export const CLIENT_WORKSPACE_PERMISSION = Object.freeze({
  contextRead: "workspace.context.read",
  workspaceManage: "workspace.manage",
  memberRead: "workspace.member.read",
  memberManage: "workspace.member.manage",
  roleRead: "workspace.role.read",
  paymentCreate: "workspace.payment.create",
  paymentRead: "workspace.payment.read"
} as const);

export const CLIENT_WORKSPACE_PERMISSION_DEFINITIONS = Object.freeze([
  { code: CLIENT_WORKSPACE_PERMISSION.contextRead, name: "Workspace context read" },
  { code: CLIENT_WORKSPACE_PERMISSION.workspaceManage, name: "Workspace settings manage" },
  { code: CLIENT_WORKSPACE_PERMISSION.memberRead, name: "Workspace members read" },
  { code: CLIENT_WORKSPACE_PERMISSION.memberManage, name: "Workspace members manage" },
  { code: CLIENT_WORKSPACE_PERMISSION.roleRead, name: "Workspace roles read" },
  { code: CLIENT_WORKSPACE_PERMISSION.paymentCreate, name: "Workspace payment create" },
  { code: CLIENT_WORKSPACE_PERMISSION.paymentRead, name: "Workspace payment read" }
] as const);
