/** Actual composed page registry. This is availability/navigation metadata, never a permission grant. */
export type AdminCapabilityPage = { path: string; title: string; group: string; permissionCode: string; permissions?: readonly string[]; pluginCode: string | null; storage?: boolean };
export const ADMIN_CAPABILITY_PAGES: readonly AdminCapabilityPage[] = [
 {path:'/admin',title:'控制台',group:'工作台',permissionCode:'admin.user.manage',pluginCode:null},
 {path:'/auth/overview',title:'授权概览',group:'权限管理',permissionCode:'admin.user.manage',permissions:['admin.user.manage','admin.role.manage'],pluginCode:null},
 {path:'/auth/admin-users',title:'管理员管理',group:'权限管理',permissionCode:'admin.user.manage',pluginCode:null},
 {path:'/auth/roles',title:'角色与权限',group:'权限管理',permissionCode:'admin.role.manage',pluginCode:null},
 {path:'/auth/menus',title:'菜单规则',group:'权限管理',permissionCode:'admin.menu.manage',pluginCode:null},
 {path:'/auth/clients',title:'客户账号',group:'业务管理',permissionCode:'admin.client.read',pluginCode:null},
 {path:'/auth/configuration',title:'系统配置',group:'基础配置',permissionCode:'admin.config.manage',pluginCode:null},
 {path:'/auth/dictionaries',title:'数据字典',group:'基础配置',permissionCode:'admin.dict.read',pluginCode:null},
 {path:'/auth/files',title:'附件管理',group:'基础配置',permissionCode:'admin.file.read',pluginCode:null,storage:true},
 {path:'/auth/secrets',title:'密钥引用',group:'基础配置',permissionCode:'admin.secret.manage',pluginCode:null},
 {path:'/auth/integrations',title:'消息通知集成',group:'基础配置',permissionCode:'admin.integration.manage',pluginCode:null},
 {path:'/auth/tasks',title:'异步任务与事件',group:'运行治理',permissionCode:'admin.runtime.read',pluginCode:null},
 {path:'/auth/audit-logs',title:'管理员日志',group:'运行治理',permissionCode:'admin.log.read',pluginCode:null},
 {path:'/auth/plugins',title:'插件管理',group:'扩展管理',permissionCode:'admin.plugin.manage',pluginCode:null},
 {path:'/auth/ai/center',title:'AI 配置总览',group:'AI 能力中心',permissionCode:'admin.config.manage',pluginCode:'aij-ai'},
 ...[['providers','模型供应商'],['models','模型列表'],['skills','Skill 广场'],['agents','Agent 与模型绑定'],['settings','AI 设置与预算']].map(([part,title])=>({path:'/auth/ai/'+part,title,group:'AI 能力中心',permissionCode:'admin.config.manage',pluginCode:'aij-ai'})),
 {path:'/auth/ai/usage',title:'用量与成本',group:'AI 能力中心',permissionCode:'admin.runtime.read',pluginCode:'aij-ai'},
 {path:'/auth/ai/traces',title:'调用审计与 Trace',group:'AI 能力中心',permissionCode:'admin.runtime.read',pluginCode:'aij-ai'},
 {path:'/auth/payments',title:'支付管理',group:'系统插件',permissionCode:'admin.payment.read',pluginCode:'aij-payment'},
 ...[
  ['', '项目概览','plugin.ai-itrade.project.view'],['/enterprise-ledger','企业与关联账号','plugin.ai-itrade.enterprise-ledger.view'],
  ['/plugin-settings','插件配置','admin.config.manage'],['/communication-settings','渠道与回复设置','admin.config.manage'],
  ['/admin-access-review','企业访问独立复核','plugin.ai-itrade.admin-access.view'],['/model-operations','模型运行与关联审计','admin.runtime.read'],
  ['/records/marketing','营销任务台账','plugin.ai-itrade.marketing-ledger.view'],['/records/trade','贸易文档台账','plugin.ai-itrade.trade-ledger.view'],
  ['/records/campaigns','活动台账','plugin.ai-itrade.campaign-ledger.view'],['/records/leads','脱敏线索台账','plugin.ai-itrade.lead-ledger.view'],
  ['/business-audit','企业业务审计','plugin.ai-itrade.business-audit.view'],
 ].map(([suffix,title,permissionCode])=>({path:'/admin/plugins/ai-itrade'+suffix,title,permissionCode,group:'AI-iTrade 业务插件',pluginCode:'ai-itrade'})),
];
export function capabilityDefinition(path: string) { return ADMIN_CAPABILITY_PAGES.find(page=>page.path===path); }
export function capabilityPermissions(page: AdminCapabilityPage, granted: ReadonlySet<string>) { return (page.permissions??[page.permissionCode]).every(code=>granted.has(code)); }
