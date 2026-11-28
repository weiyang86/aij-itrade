"use strict";
const WORKSPACE_ADMIN_READ="admin.workspace.read", WORKSPACE_ADMIN_MANAGE="admin.workspace.manage";
const WORKSPACE_ADMIN_GRANT_MANAGE="admin.workspace.grant.manage";
const WORKSPACE_ADMIN_DEFINITIONS=Object.freeze([
 {code:WORKSPACE_ADMIN_READ,name:"AIJ 组织与部门查看",action:"read-workspaces",path:"/api/admin/workspaces"},
 {code:WORKSPACE_ADMIN_MANAGE,name:"AIJ 组织与部门维护",action:"manage-workspaces",path:"/api/admin/workspaces"},
 {code:WORKSPACE_ADMIN_GRANT_MANAGE,name:"AIJ 组织后台授权管理",action:"manage-workspace-grants",path:"/api/admin/workspaces/:workspaceId/admin-grants"}
].map(Object.freeze));
module.exports={WORKSPACE_ADMIN_READ,WORKSPACE_ADMIN_MANAGE,WORKSPACE_ADMIN_GRANT_MANAGE,WORKSPACE_ADMIN_DEFINITIONS};
