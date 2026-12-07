import { b31Registration } from "./b31-registration.mjs";
import { b32Registration } from "./b32-registration.mjs";
import { b33Registration } from "./b33-registration.mjs";
import { b34Registration } from "./b34-registration.mjs";
import { b35Registration } from "./b35-registration.mjs";
import { b36Registration } from "./b36-registration.mjs";
import { b37Registration } from "./b37-registration.mjs";
import { b38Registration } from "./b38-registration.mjs";
import { b39Registration } from "./b39-registration.mjs";
import { b40Registration } from "./b40-registration.mjs";
import { b41Registration } from "./b41-registration.mjs";
import { b42Registration } from "./b42-registration.mjs";
import { b43Registration } from "./b43-registration.mjs";
import { b44Registration } from "./b44-registration.mjs";
import { b45Registration } from "./b45-registration.mjs";
import { b46Registration } from "./b46-registration.mjs";
import { b47Registration } from "./b47-registration.mjs";
import { b48Registration } from "./b48-registration.mjs";
import { fileURLToPath } from 'node:url';
import { b5Registration } from './b5-registration.mjs';
import { b6Registration } from './b6-registration.mjs';
import { b7Registration } from './b7-registration.mjs';
import { b7ReportRegistration } from './b7-report-registration.mjs';
import { b7AdminRegistration } from './b7-admin-registration.mjs';
import { b8Registration } from './b8-registration.mjs';
import { b9Registration } from './b9-registration.mjs';
import { b10Registration } from './b10-registration.mjs';
import { b11Registration } from './b11-registration.mjs';
import { b12Registration } from './b12-registration.mjs';
import { b13Registration } from './b13-registration.mjs';
import { b14Registration } from './b14-registration.mjs';
import { b15Registration } from './b15-registration.mjs';
import { b16Registration } from './b16-registration.mjs';
import { b17ERegistration } from './b17-e-registration.mjs';
import { b17Registration } from './b17-registration.mjs';
import { b18Registration } from './b18-registration.mjs';
import { b19Registration } from './b19-registration.mjs';
import { b20Registration } from './b20-registration.mjs';
import { b21Registration } from './b21-registration.mjs';
import { b23Registration } from './b23-registration.mjs';
import { b26Registration } from './b26-registration.mjs';
import { b27Registration } from './b27-registration.mjs';
import { b28Registration } from './b28-registration.mjs';
import { b29Registration } from './b29-registration.mjs';
import { b30Registration } from './b30-registration.mjs';
import { b25Registration } from './b25-registration.mjs';
import { b24Registration } from './b24-registration.mjs';
import { b22Registration } from './b22-registration.mjs';

// A new batch must never silently resolve to a historical task with the same ID.
for (const id of Object.keys(b11Registration)) {
  if ([b10Registration, b9Registration, b8Registration, b5Registration, b7ReportRegistration, b7AdminRegistration, b6Registration, b7Registration]
    .some(batch => Object.hasOwn(batch, id))) throw new Error('Duplicate B11 verification task: ' + id);
}

const reporter = fileURLToPath(new URL('../reporter.mjs', import.meta.url));
for (const id of Object.keys(b12Registration)) {
  if ([b11Registration, b10Registration, b9Registration, b8Registration, b5Registration, b7ReportRegistration, b7AdminRegistration, b6Registration, b7Registration]
    .some(batch => Object.hasOwn(batch, id))) throw new Error('Duplicate B12 verification task: ' + id);
}
const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
for (const id of Object.keys(b15Registration)) {
  if ([b14Registration, b13Registration, b12Registration, b11Registration, b10Registration, b9Registration, b8Registration,
    b5Registration, b7ReportRegistration, b7AdminRegistration, b6Registration, b7Registration].some(batch => Object.hasOwn(batch, id)))
    throw new Error('Duplicate B15 verification task: ' + id);
}
for (const id of Object.keys(b14Registration)) {
  if ([b13Registration, b12Registration, b11Registration, b10Registration, b9Registration, b8Registration, b5Registration,
    b7ReportRegistration, b7AdminRegistration, b6Registration, b7Registration].some(batch => Object.hasOwn(batch, id)))
    throw new Error('Duplicate B14 verification task: ' + id);
}
for (const id of Object.keys(b13Registration)) {
  if ([b12Registration, b11Registration, b10Registration, b9Registration, b8Registration, b5Registration,
    b7ReportRegistration, b7AdminRegistration, b6Registration, b7Registration].some(batch => Object.hasOwn(batch, id)))
    throw new Error('Duplicate B13 verification task: ' + id);
}
const testEffects = { writes: ['.artifacts/itrade-test/', '.local-data/ai-itrade/test/'], services: ['owned AI-iTrade test PostgreSQL:127.0.0.1:55440', 'owned AI-iTrade test API:127.0.0.1:4776'], testDatabase: true, uniqueWriter: true };
const prerequisite = {
  id: 'node-and-pinned-package-manager',
  command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'],
  files: ['package.json', 'pnpm-lock.yaml', 'scripts/verification/itrade/baseline-check.mjs'],
  verification: ['实际Node24、锁定pnpm版本和独立业务安装目录；不连接数据库'], effects
};
export const itradeRegistration = {
  ...b29Registration,
  ...b30Registration,
  ...b31Registration,
  ...b32Registration,
  ...b33Registration,
  ...b34Registration,
  ...b35Registration,
  ...b36Registration,
  ...b37Registration,
  ...b38Registration,
  ...b39Registration,
  ...b40Registration,
  ...b41Registration,
  ...b42Registration,
  ...b43Registration,
  ...b44Registration,
  ...b45Registration,
  ...b46Registration,
  ...b47Registration,
  ...b48Registration,
  ...b27Registration,
  ...b28Registration,
  ...b26Registration,
  ...b25Registration,
  ...b24Registration,
  ...b23Registration,
  ...b22Registration,
  ...b21Registration,
  ...b20Registration,
  ...b19Registration,
  ...b18Registration,
  ...b17ERegistration,
  ...b17Registration,
  ...b16Registration,
  ...b15Registration,
  ...b13Registration,
  ...b14Registration,
  ...b12Registration,
  ...b11Registration,
  ...b10Registration,
  ...b9Registration,
  ...b8Registration,
  ...b5Registration,
  ...b7ReportRegistration,
  ...b7AdminRegistration,
  ...b6Registration,
  ...b7Registration,
  'IT-002-D': {
    title: '[IT-B4/F] 补齐底座文件访问关联审计',
    prerequisites: [prerequisite, {
      id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'],
      files: ['scripts/ai-itrade/test-config.mjs', 'scripts/ai-itrade/test-database.mjs'], verification: ['文件审计真实验证仅本项目55440身份/容器/卷；每个HTTP重检'], effects: testEffects
    }],
    steps: [{
      id: 'file-audit-execute-controller-and-safe-read-projection', kind: 'check',
      command: ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '--test-reporter=spec', '-r', 'ts-node/register', 'src/files/file-access-audit/file-access-audit.test.ts', 'src/files/file-access-audit/controller-wiring.test.ts', 'src/audit-log/file-access-audit.test.ts', 'src/audit-log/itrade-auth-audit.test.ts'],
      files: ['apps/api/src/files/file-access-audit/file-access-audit.service.ts', 'apps/api/src/audit-log/audit-redaction.ts', 'apps/api/src/audit-log/audit-query.service.ts'],
      verification: ['184目标：82执行器/摘要关联、3实际Controller审计先于bytes、12安全投影/查询及原87认证审计；替身不冒充PG'], effects
    }, {
      id: 'file-audit-full-api-types', kind: 'check', command: ['pnpm', '--filter', '@aij/api', 'typecheck'],
      files: ['apps/api/src/files/client-files.controller.ts', 'apps/api/src/files/admin-files.controller.ts', 'apps/api/src/files/file-access-audit/file-access-audit.module.ts'], verification: ['原文件owner/可信principal/唯一Prisma AuditLog共享装配和完整API源码/测试类型；通用storage-only模块不新增DB依赖'], effects
    }, {
      id: 'file-audit-full-web-types', kind: 'check', command: ['pnpm', '--filter', '@aij/web', 'typecheck'],
      files: ['apps/web/app/components/admin-audit-logs.tsx'], verification: ['既有Admin审计页精确文件元数据白名单，完整Web类型'], effects
    }, {
      id: 'file-audit-scoped-lint', kind: 'check', command: ['pnpm', 'exec', 'eslint', 'apps/api/src/files/file-access-audit', 'apps/api/src/files/client-files.controller.ts', 'apps/api/src/files/admin-files.controller.ts', 'apps/api/src/files/client-files.module.ts', 'apps/api/src/files/admin-files.module.ts', 'apps/api/src/audit-log/file-access-audit.test.ts', 'apps/api/src/audit-log/audit-redaction.ts', 'apps/api/src/audit-log/audit-query.service.ts', 'apps/web/app/components/admin-audit-logs.tsx', 'scripts/ai-itrade/file-reuse/verify-http.mjs', '--max-warnings=0'],
      files: ['apps/api/src/files/file-access-audit/file-audit-record.ts'], verification: ['审计writer/共享读取投影/Controller/UI与真实验证入口定向lint'], effects
    }, {
      id: 'file-audit-real-http-success-failure-and-private-correlation', kind: 'check',
      command: [process.execPath, 'scripts/ai-itrade/file-reuse/verify-http.mjs', '--execute', '--file-audit'],
      files: ['scripts/ai-itrade/file-reuse/verify-http.mjs'], verification: ['42真实HTTP；原文件28、无效媒体400/异源403、UUID与摘要CID查询11类文件成功/失败事件和真实PG元数据/身份；匿名/无权守卫审计仍原owner'], effects: testEffects, timeoutMs: 120000
    }]
  },
  'IT-002-C': {
    title: '[IT-B4/E] 验证独立文件存储与底座文件入口',
    prerequisites: [prerequisite, {
      id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'],
      files: ['scripts/ai-itrade/test-config.mjs', 'scripts/ai-itrade/test-database.mjs'], verification: ['每请求重验本项目55440实际身份/容器/卷与独立test存储'], effects: testEffects
    }],
    steps: [{
      id: 'fixed-file-definitions-and-http-isolation-targets', kind: 'node-test',
      command: [process.execPath, '--test', '--test-reporter=' + reporter, 'scripts/ai-itrade/file-reuse/plan.test.mjs', 'scripts/ai-itrade/file-reuse/runner.test.mjs', 'scripts/ai-itrade/file-reuse/http-contract.test.mjs', 'scripts/ai-itrade/core-management-resources/plan.test.mjs', 'scripts/ai-itrade/core-management-resources/runner.test.mjs', 'scripts/ai-itrade/core-management-resources/source.test.mjs'],
      files: ['scripts/ai-itrade/file-reuse/plan.mjs', 'scripts/ai-itrade/file-reuse/runner.mjs'],
      testFiles: ['scripts/ai-itrade/file-reuse/plan.test.mjs', 'scripts/ai-itrade/file-reuse/runner.test.mjs', 'scripts/ai-itrade/file-reuse/http-contract.test.mjs', 'scripts/ai-itrade/core-management-resources/plan.test.mjs', 'scripts/ai-itrade/core-management-resources/runner.test.mjs', 'scripts/ai-itrade/core-management-resources/source.test.mjs'], verification: ['16新目标与原17目标，固定声明/冲突/执行器/脱敏，替身不冒充PG'], effects
    }, {
      id: 'file-reuse-strict-checkjs', kind: 'check', command: ['pnpm', 'exec', 'tsc', '-p', 'scripts/ai-itrade/file-reuse/tsconfig.json'],
      files: ['scripts/ai-itrade/file-reuse/tsconfig.json'], verification: ['文件固定入口strict/checkJs'], effects
    }, {
      id: 'file-link-web-types', kind: 'check', command: ['pnpm', '--filter', '@aij/web', 'typecheck'],
      files: ['apps/web/app/admin/plugins/ai-itrade/foundation-links.ts'], verification: ['既有文件页与仅按真实菜单/权限启用附件入口的完整Web类型'], effects
    }, {
      id: 'file-metadata-real-pg-repeat-no-grants', kind: 'check', command: [process.execPath, 'scripts/verification/itrade/file-reuse-pg.mjs'],
      files: ['scripts/verification/itrade/file-reuse-pg.mjs'], verification: ['3项真实PG：file重复0、原core计划0、原grant/plugin不变及顶层file菜单'], effects: testEffects
    }, {
      id: 'file-roundtrip-real-http', kind: 'check', command: [process.execPath, 'scripts/ai-itrade/file-reuse/verify-http.mjs', '--execute'],
      files: ['scripts/ai-itrade/file-reuse/verify-http.mjs'], verification: ['28真实HTTP，纯合成上传/本人和Admin下载字节一致、匿名/他人/无权/跨项目/缺失拒绝、关联登录及拒绝审计；文件专用事件缺口由174单独处理'], effects: testEffects, timeoutMs: 120000
    }, {
      id: 'file-reuse-scoped-lint', kind: 'check', command: ['pnpm', 'exec', 'eslint', 'scripts/ai-itrade/file-reuse', 'scripts/verification/itrade/file-reuse-pg.mjs', 'apps/web/app/admin/plugins/ai-itrade/foundation-links.ts', '--max-warnings=0'],
      files: ['scripts/verification/itrade/file-reuse-pg.mjs'], verification: ['脚本与宿主适配定向lint'], effects
    }]
  },
  'IT-038-A': {
    title: '[IT-B4/C] 还原项目概览布局并保持真实授权', prerequisites: [prerequisite],
    steps: [{
      id: 'full-layout-without-business-grants-and-real-menu-adapter', kind: 'node-test',
      command: [process.execPath, '--test', '--test-reporter=' + reporter, 'apps/web/app/ai-itrade/_components/admin-overview/admin-overview.test.mjs'],
      files: ['apps/web/app/ai-itrade/_components/admin-overview/model.ts', 'apps/web/app/ai-itrade/_components/admin-overview/admin-overview.tsx', 'apps/web/app/admin/plugins/ai-itrade/foundation-links.ts'],
      testFiles: ['apps/web/app/ai-itrade/_components/admin-overview/admin-overview.test.mjs'], verification: ['原27目标加授权待接入与真实菜单/权限双匹配；full不扩大业务授权、未知值不补0、撤权与失效清空'], effects
    }, {
      id: 'full-overview-strict-types', kind: 'check', command: ['pnpm', 'exec', 'tsc', '-p', 'apps/web/app/ai-itrade/_components/admin-overview/tsconfig.json'],
      files: ['apps/web/app/ai-itrade/_components/admin-overview/tsconfig.json'], verification: ['概览与合同strict类型'], effects
    }, {
      id: 'full-overview-real-host-web-types', kind: 'check', command: ['pnpm', '--filter', '@aij/web', 'typecheck'],
      files: ['apps/web/app/admin/plugins/ai-itrade/project-host.tsx'], verification: ['完整Web类型，实际宿主只传入口授权，业务授权unresolved不冒充全部受限或project'], effects
    }, {
      id: 'full-overview-scoped-lint', kind: 'check', command: ['pnpm', 'exec', 'eslint', 'apps/web/app/ai-itrade/_components/admin-overview', 'apps/web/app/admin/plugins/ai-itrade/project-host.tsx', 'apps/web/app/admin/plugins/ai-itrade/foundation-links.ts', '--max-warnings=0'],
      files: ['apps/web/app/admin/plugins/ai-itrade/project-host.tsx'], verification: ['概览组件和真实宿主定向lint'], effects
    }]
  },
  'IT-002-A': {
    title: '[IT-B4/A] 复用 Admin 外壳与分组导航', prerequisites: [prerequisite],
    steps: [{
      id: 'admin-frame-real-react-and-drawer-boundaries', kind: 'node-test',
      command: [process.execPath, '--test', '--test-reporter=' + reporter, 'apps/web/app/components/itrade-admin-shell/frame.test.mjs'],
      files: ['apps/web/app/components/itrade-admin-shell/ITradeAdminFrame.tsx', 'apps/web/app/components/itrade-admin-shell/menu-tree.ts', 'apps/web/app/components/itrade-admin-shell/drawer.ts'],
      testFiles: ['apps/web/app/components/itrade-admin-shell/frame.test.mjs'], verification: ['10项真实React/Next Link渲染、授权输入过滤与抽屉模型；真实页面键盘另验，不冒充DOM'], effects
    }, {
      id: 'admin-frame-strict-types', kind: 'check', command: ['pnpm', 'exec', 'tsc', '--noEmit', '-p', 'apps/web/app/components/itrade-admin-shell/typecheck.json'],
      files: ['apps/web/app/components/itrade-admin-shell/typecheck.json'], verification: ['独立外壳strict类型'], effects
    }, {
      id: 'admin-frame-host-types', kind: 'check', command: ['pnpm', '--filter', '@aij/web', 'typecheck'],
      files: ['apps/web/app/components/admin-shell.tsx'], verification: ['公共宿主使用原会话/CSRF/权限Provider和B3错密码401分支；完整Web类型'], effects
    }, {
      id: 'admin-frame-scoped-lint', kind: 'check', command: ['pnpm', 'exec', 'eslint', 'apps/web/app/components/itrade-admin-shell', 'apps/web/app/components/admin-shell.tsx', '--max-warnings=0'],
      files: ['apps/web/app/components/admin-shell.tsx'], verification: ['外壳与宿主定向lint'], effects
    }]
  },
  'IT-002-B': {
    title: '[IT-B4/B] 装配底座核心管理菜单与可用能力',
    prerequisites: [prerequisite, {
      id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'],
      files: ['scripts/ai-itrade/test-config.mjs', 'scripts/ai-itrade/test-database.mjs'],
      verification: ['核心管理元数据与真实HTTP仅本项目55440/ai_itrade_test，实际身份/容器/卷重验'], effects: testEffects
    }],
    steps: [{
      id: 'fixed-core-resource-plan-and-transaction-boundaries', kind: 'node-test',
      command: [process.execPath, '--test', '--test-reporter=' + reporter, 'scripts/ai-itrade/core-management-resources/plan.test.mjs', 'scripts/ai-itrade/core-management-resources/runner.test.mjs', 'scripts/ai-itrade/core-management-resources/source.test.mjs'],
      files: ['scripts/ai-itrade/core-management-resources/resources.mjs', 'scripts/ai-itrade/core-management-resources/runner.mjs'],
      testFiles: ['scripts/ai-itrade/core-management-resources/plan.test.mjs', 'scripts/ai-itrade/core-management-resources/runner.test.mjs', 'scripts/ai-itrade/core-management-resources/source.test.mjs'],
      verification: ['17项纯声明/当前源码/执行器替身边界，含中文真实路径CLI修复；不冒充PG'], effects
    }, {
      id: 'core-resource-strict-checkjs', kind: 'check', command: ['pnpm', 'exec', 'tsc', '-p', 'scripts/ai-itrade/core-management-resources/tsconfig.json'],
      files: ['scripts/ai-itrade/core-management-resources/tsconfig.json'], verification: ['独立四实现strict/checkJs和真实Prisma输入类型'], effects
    }, {
      id: 'core-management-modal-web-types', kind: 'check', command: ['pnpm', '--filter', '@aij/web', 'typecheck'],
      files: ['apps/web/app/components/admin-users.tsx', 'apps/web/app/components/admin-roles.tsx', 'apps/web/app/components/admin-dictionaries.tsx', 'apps/web/app/components/admin-configuration.tsx'],
      verification: ['修复真实页面首次编辑空值的四类Form生命周期与字段类型；真实DOM保存/重读另留证'], effects
    }, {
      id: 'core-resource-real-pg-idempotency-and-rollback', kind: 'check', command: [process.execPath, 'scripts/verification/itrade/core-management-pg.mjs'],
      files: ['scripts/verification/itrade/core-management-pg.mjs'], verification: ['当前幂等0；真实PG事务内自有叶节点插入后除零回滚、停用软删拒绝；原grant及插件菜单不变'], effects: testEffects
    }, {
      id: 'six-core-functions-real-http-and-correlated-audit', kind: 'check', command: [process.execPath, 'scripts/verification/itrade/core-management-http.mjs'],
      files: ['scripts/verification/itrade/core-management-http.mjs'], verification: ['六类授权菜单/API及匿名401/无权403，真实管理员/角色/字典CRUD、配置版本/跨scope拒绝及恢复、撤权/停用旧会话、关联审计脱敏；页面另由总控实际打开'], effects: testEffects, timeoutMs: 120000
    }]
  },
  'IT-006-C': {
    title: '[IT-006/B4] 核验认证渠道与验证码联调条件',
    prerequisites: [prerequisite, {
      id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'],
      files: ['scripts/ai-itrade/test-config.mjs', 'scripts/ai-itrade/test-database.mjs'],
      verification: ['即使只读核验也先重验本项目55440/ai_itrade_test实际身份/容器/卷'], effects: testEffects
    }],
    steps: [{
      id: 'read-only-channel-readiness-not-authentication-pass', kind: 'check',
      command: [process.execPath, 'scripts/verification/itrade/auth-readiness.mjs'],
      files: ['scripts/verification/itrade/auth-readiness.mjs', 'apps/api/src/client-auth/client-auth-notification.adapter.ts', 'docs/ai-itrade/execution/b4/IT-006-readiness.md'],
      verification: ['只读核验四源文件未变方复用B3真实HTTP；当前隔离test pending仍零Token/会话/home；审计完成但认证渠道明确BLOCKED，不解锁112/113'],
      effects: { writes: ['.artifacts/'], services: ['owned AI-iTrade test PostgreSQL:127.0.0.1:55440'], testDatabase: true, uniqueWriter: true }
    }]
  },
  'IT-006-B': {
    title: '[IT-006/S2] 客户账号受控停用与会话失效',
    prerequisites: [prerequisite, {
      id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'],
      files: ['scripts/ai-itrade/test-config.mjs', 'scripts/ai-itrade/test-database.mjs'], verification: ['本项目test身份/容器/卷归属；所有HTTP/PG写前重检'], effects: testEffects
    }],
    steps: [{
      id: 'account-status-definitions-idempotent-no-grants', kind: 'check', command: [process.execPath, 'scripts/ai-itrade/account-status-resources.mjs'],
      files: ['scripts/ai-itrade/account-status-resources.mjs', 'scripts/client-directory-policy.cjs'], verification: ['仅read/manage固定定义，不恢复停用权限、不自动授予非超级角色'], effects: testEffects
    }, {
      id: 'account-status-transaction-helper', kind: 'check', command: ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '--test-reporter=dot', '-r', 'ts-node/register', 'src/admin-clients/account-status/change-client-account-status.test.ts'],
      files: ['apps/api/src/admin-clients/account-status/change-client-account-status.ts'], verification: ['26项实际helper边界/原字段保留/输入不可变；事务替身不冒充PG'], effects
    }, {
      id: 'account-status-react-controlled-lifecycle', kind: 'node-test', command: [process.execPath, '--test', '--test-reporter=' + reporter, 'apps/web/app/components/client-account-status/client-account-status.test.mjs'],
      files: ['apps/web/app/components/client-account-status/client-account-status-controls.tsx'], testFiles: ['apps/web/app/components/client-account-status/client-account-status.test.mjs'], verification: ['17项实际React/事件/密码清除/受控状态/迟到失效'], effects
    }, {
      id: 'account-status-api-types', kind: 'check', command: ['pnpm', '--filter', '@aij/api', 'typecheck'], files: ['apps/api/src/admin-clients/admin-client-directory.controller.ts', 'apps/api/src/admin-clients/admin-client-directory.service.ts', 'apps/api/src/auth/auth.service.ts'], verification: ['真实权限/Controller/DTO/事务复核及共享认证类型'], effects
    }, {
      id: 'account-status-web-types', kind: 'check', command: ['pnpm', '--filter', '@aij/web', 'typecheck'], files: ['apps/web/app/components/admin-client-directory.tsx'], verification: ['实际目录装配/读回/受控表单类型'], effects
    }, {
      id: 'account-status-real-http-pg-and-denials', kind: 'check', command: [process.execPath, 'scripts/verification/itrade/account-status-http.mjs'],
      files: ['scripts/verification/itrade/account-status-http.mjs'], verification: ['真实授权/只读角色拒绝/匿名/密码复核/CSRF、并发幂等停用/旧会话及新登录拒绝/启用不复活、未验证拒绝、真实PG回滚与login锁竞争、重读及安全关联审计；不关闭父112'], effects: testEffects, timeoutMs: 120000
    }]
  },
  'IT-045-B': {
    title: '[IT-045/S2] 真实邮箱登录适配组件', prerequisites: [prerequisite],
    steps: [{
      id: 'email-login-model-ssr-and-real-dom-events', kind: 'node-test',
      command: [process.execPath, '--test', '--test-reporter=' + reporter, 'apps/web/app/ai-itrade/_components/login-form/login-form.test.mjs', 'apps/web/app/ai-itrade/_components/email-login/email-login.test.mjs', 'apps/web/app/ai-itrade/_components/email-login/email-login.browser.test.mjs'],
      files: ['apps/web/app/ai-itrade/_components/login-form/model.ts', 'apps/web/app/ai-itrade/_components/login-form/login-form.tsx', 'apps/web/app/ai-itrade/_components/email-login/email-login.tsx'],
      testFiles: ['apps/web/app/ai-itrade/_components/login-form/login-form.test.mjs', 'apps/web/app/ai-itrade/_components/email-login/email-login.test.mjs', 'apps/web/app/ai-itrade/_components/email-login/email-login.browser.test.mjs'],
      verification: ['47项原18/新输入策略9/真实ReactDOM事件19+harness；静态回调fixture不冒充真实认证'],
      effects: { ...effects, writes: ['.artifacts/itrade-test/email-login/'] }, timeoutMs: 120000
    }, {
      id: 'email-login-cookie-confirmation-boundary', kind: 'node-test',
      command: [process.execPath, '--test', '--test-reporter=' + reporter, 'scripts/verification/itrade/host-adapters.test.mjs'],
      files: ['apps/web/app/ai-itrade/_host/adapters.ts'], testFiles: ['scripts/verification/itrade/host-adapters.test.mjs'],
      verification: ['6项SDK Cookie/编码范围/真实认证后同一身份me确认、旧或坏会话拒绝、原样密码与请求关联ID'], effects
    }, {
      id: 'email-login-strict-component-types', kind: 'check',
      command: ['pnpm', 'exec', 'tsc', '--noEmit', '-p', 'apps/web/app/ai-itrade/_components/email-login/tsconfig.json'],
      files: ['apps/web/app/ai-itrade/_components/email-login/tsconfig.json'], verification: ['真实组件/模型/共享合同strict检查'], effects
    }, {
      id: 'real-email-login-host-web-types', kind: 'check', command: ['pnpm', '--filter', '@aij/web', 'typecheck'],
      files: ['apps/web/app/ai-itrade/login/page.tsx', 'apps/web/app/ai-itrade/_host/email-login-host.tsx', 'apps/web/app/ai-itrade/_host/adapters.ts'],
      verification: ['真实public宿主/认证适配器与Web类型；真实HTTP页面另由总控记录，不冒称手机号/完整注册通过'], effects
    }]
  },
  'IT-006-A': {
    title: '[IT-006/S1] 账号与企业审计安全投影',
    prerequisites: [prerequisite, {
      id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'],
      files: ['scripts/ai-itrade/test-config.mjs', 'scripts/ai-itrade/test-database.mjs'], verification: ['本项目隔离test目标、容器/卷/身份；真实HTTP写前再查目标'], effects: testEffects
    }],
    steps: [{
      id: 'auth-and-enterprise-safe-audit-projection', kind: 'check',
      command: ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '--test-reporter=dot', '-r', 'ts-node/register', 'src/audit-log/itrade-auth-audit.test.ts'],
      files: ['apps/api/src/audit-log/audit-redaction.ts', 'apps/api/src/audit-log/itrade-auth-audit.test.ts'],
      verification: ['87项实际projectAudit/redactText：真实动作/固定owner路径/敏感与任意query值/旧状态及嵌套内容拒绝披露'], effects
    }, {
      id: 'auth-audit-writer-and-read-api-types', kind: 'check', command: ['pnpm', '--filter', '@aij/api', 'typecheck'],
      files: ['apps/api/src/client-auth/client-auth.service.ts', 'apps/api/src/plugins/ai-itrade/enterprise-service.ts', 'apps/api/src/plugins/ai-itrade/enterprise-repository.ts'],
      verification: ['既有写审计PATCH/failed归一及投影真实API类型检查，不改历史行或放宽状态白名单'], effects
    }, {
      id: 'auth-audit-real-query-and-channel-refusal', kind: 'check',
      command: [process.execPath, 'scripts/verification/itrade/auth-audit-http.mjs'],
      files: ['scripts/verification/itrade/auth-audit-http.mjs'],
      verification: ['25项真实HTTP/PG：授权list/detail元数据及脱敏、匿名401/普通403、实际企业读拒绝failed、改密失败PATCH、注册202仍待验证无token/session/home、手机400；渠道缺失不记成功'], effects: testEffects
    }]
  },
  'IT-005-E': {
    title: '[IT-005] 落地企业归属与工作台上下文',
    prerequisites: [prerequisite, {
      id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'],
      files: ['scripts/ai-itrade/test-config.mjs', 'scripts/ai-itrade/test-database.mjs'], verification: ['总控本项目隔离test数据库与身份/容器/卷归属核验'], effects: testEffects
    }],
    steps: [{
      id: 'enterprise-parent-evidence-and-live-scope-closeout', kind: 'check',
      command: [process.execPath, 'scripts/verification/itrade/enterprise-closeout.mjs'],
      files: ['scripts/verification/itrade/enterprise-closeout.mjs'],
      verification: ['复用A/B/C/D正式PASS且实现文件未变；实查一项目两企业/六home/六合成归属/两分派、健康/就绪和匿名401、对应SHA截图；显式保留原生popup键盘人工项与OWNER待验，不等于后续账号/操作/导出通过'], effects: testEffects
    }]
  },
  'IT-005-D': {
    title: '[IT-005/S3] 当前企业与授权范围工作台组件', prerequisites: [prerequisite],
    steps: [{
      id: 'enterprise-workspace-real-react-and-controlled-events', kind: 'node-test',
      command: [process.execPath, '--test', '--test-reporter=' + reporter, 'apps/web/app/ai-itrade/_components/enterprise-workspace/enterprise-workspace.test.mjs'],
      files: ['apps/web/app/ai-itrade/_components/enterprise-workspace/enterprise-workspace.tsx', 'apps/web/app/ai-itrade/_components/enterprise-workspace/model.ts'],
      testFiles: ['apps/web/app/ai-itrade/_components/enterprise-workspace/enterprise-workspace.test.mjs'],
      verification: ['36项真实React渲染与受控事件、状态/跨身份/旧context/权限/合成标记；不冒充浏览器'], effects
    }, {
      id: 'enterprise-cookie-transport-and-selection-boundary', kind: 'node-test',
      command: [process.execPath, '--test', '--test-reporter=' + reporter, 'scripts/verification/itrade/host-adapters.test.mjs'],
      files: ['apps/web/app/ai-itrade/_host/adapters.ts'], testFiles: ['scripts/verification/itrade/host-adapters.test.mjs'],
      verification: ['4项实际SDK Cookie/私有读、编码选择不注入role/project、无自报Workspace/身份与拒绝关联ID；网络替身不冒充真实联调'], effects
    }, {
      id: 'enterprise-workspace-component-strict-types', kind: 'check',
      command: ['pnpm', 'exec', 'tsc', '-p', 'apps/web/app/ai-itrade/_components/enterprise-workspace/tsconfig.json', '--noEmit'],
      files: ['apps/web/app/ai-itrade/_components/enterprise-workspace/tsconfig.json'], verification: ['组件/模型/合同strict类型检查'], effects
    }, {
      id: 'enterprise-host-web-types', kind: 'check', command: ['pnpm', '--filter', '@aij/web', 'typecheck'],
      files: ['apps/web/app/ai-itrade/_host/client-host.tsx', 'apps/web/app/ai-itrade/_host/adapters.ts'],
      verification: ['实际受保护宿主与共享合同接线类型检查；浏览器证据另记'], effects
    }]
  },
  'IT-005-C': {
    title: '[IT-005/验收] 接入 AIJ 企业成员关系并验收工作台企业范围',
    prerequisites: [prerequisite, {
      id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'],
      files: ['scripts/ai-itrade/test-config.mjs', 'scripts/ai-itrade/test-database.mjs'], verification: ['仅B3隔离test目标；HTTP撤权探针每次写入重新检查身份与归属'], effects: testEffects
    }],
    steps: [{
      id: 'enterprise-domain-three-role-scope-and-records', kind: 'check',
      command: ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '--test-reporter=dot', '-r', 'ts-node/register', 'src/plugins/ai-itrade/enterprise-context/enterprise-context.test.ts'],
      files: ['apps/api/src/plugins/ai-itrade/enterprise-context/enterprise-context.ts', 'apps/api/src/plugins/ai-itrade/enterprise-context/enterprise-context.test.ts'],
      verification: ['173项：实际三角色/唯一home/显式授权/本人或分派记录、伪造过期跨项目拒绝；不是HTTP证据'], effects
    }, {
      id: 'enterprise-actual-api-types', kind: 'check', command: ['pnpm', '--filter', '@aij/api', 'typecheck'],
      files: ['apps/api/src/plugins/ai-itrade/enterprise-service.ts', 'apps/api/src/plugins/ai-itrade/ai-itrade.controller.ts'],
      verification: ['真实repository/guard/controller/service与API源码和测试类型检查'], effects
    }, {
      id: 'enterprise-live-http-revocation-and-audit', kind: 'check',
      command: [process.execPath, 'scripts/verification/itrade/enterprise-http.mjs'],
      files: ['scripts/verification/itrade/enterprise-http.mjs'],
      verification: ['47项真实HTTP/PG：两企业三角色、管理员显式跨企、普通本人/分派、匿名401/伪造403/停用与撤权即失效、服务端关联审计；此阶段不表示页面或父卡已通过'], effects: testEffects
    }]
  },
  'IT-005-B': {
    title: '[IT-005/S2] 企业样例归属与幂等准备脚本',
    prerequisites: [prerequisite, {
      id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'],
      files: ['scripts/ai-itrade/test-config.mjs', 'scripts/ai-itrade/test-database.mjs'], verification: ['仅B3独立test库与连接身份、Docker归属通过后准备样例'], effects: testEffects
    }],
    steps: [{
      id: 'enterprise-fixture-plans-and-sql-boundary', kind: 'node-test',
      command: [process.execPath, '--test', '--test-reporter=' + reporter, 'scripts/ai-itrade/enterprise-fixtures/fixtures.test.mjs'],
      files: ['scripts/ai-itrade/enterprise-fixtures/plan.mjs', 'scripts/ai-itrade/enterprise-fixtures/main.mjs', 'scripts/ai-itrade/enterprise-fixtures/repository.mjs'],
      testFiles: ['scripts/ai-itrade/enterprise-fixtures/fixtures.test.mjs'],
      verification: ['55项纯归属/未知身份/错项目/改派拒绝/撤权不修复与参数化SQL回归'], effects
    }, {
      id: 'enterprise-fixture-strict-types', kind: 'check', command: ['pnpm', 'exec', 'tsc', '-p', 'scripts/ai-itrade/enterprise-fixtures/tsconfig.json'],
      files: ['scripts/ai-itrade/enterprise-fixtures/tsconfig.json'], verification: ['fixture/计划器局部严格类型检查'], effects
    }, {
      id: 'enterprise-fixture-live-pg', kind: 'check', command: [process.execPath, 'scripts/verification/itrade/enterprise-fixtures-live.mjs'],
      files: ['scripts/verification/itrade/enterprise-fixtures-live.mjs'],
      verification: ['真实PG幂等/双连接并发/原密码保留/归属冲突整批拒绝/撤权与停用不恢复；测试改动finally恢复'], effects: testEffects
    }]
  },
  'IT-005-A': {
    title: '[IT-005/S4] 企业映射存储与数据库约束',
    prerequisites: [prerequisite, {
      id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'],
      files: ['scripts/ai-itrade/test-config.mjs', 'scripts/ai-itrade/test-database.mjs'],
      verification: ['B3独立ai_itrade_test数据库/连接身份、55440端口与容器/卷归属'], effects: testEffects
    }],
    steps: [{
      id: 'enterprise-schema-validate', kind: 'check', command: ['pnpm', '--filter', '@aij/api', 'prisma:validate'],
      files: ['apps/api/prisma/schema.prisma', 'apps/api/prisma/migrations/20261127120000_ai_itrade_enterprise_ownership/migration.sql'],
      verification: ['4张业务归属表的真实Prisma schema关系校验；无复制身份/角色/grant表'], effects
    }, {
      id: 'enterprise-migration-ledger', kind: 'check', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'status'],
      files: ['scripts/ai-itrade/test-database.mjs'], verification: ['本地38项迁移校验账本/状态与已审查SQL一致，不改旧37项'], effects: testEffects
    }, {
      id: 'enterprise-real-pg-scope-constraints', kind: 'check', command: [process.execPath, 'scripts/verification/itrade/enterprise-storage.mjs'],
      files: ['scripts/verification/itrade/enterprise-storage.mjs'],
      verification: ['原生PG验证4表、重复归属/映射拒绝、home/记录/分派跨项目FK及未知成员拒绝；探针写入全回滚'], effects: testEffects
    }, {
      id: 'enterprise-shared-contracts', kind: 'check', command: ['pnpm', '--filter', '@aij/contracts', 'build'],
      files: ['packages/contracts/src/ai-itrade.ts'], verification: ['C1.1共享JSON合同真实构建及类型导出'],
      effects: { ...effects, writes: ['.artifacts/', 'packages/contracts/dist/'] }
    }, {
      id: 'enterprise-repository-api-types', kind: 'check', command: ['pnpm', '--filter', '@aij/api', 'typecheck'],
      files: ['apps/api/src/plugins/ai-itrade/enterprise-repository.ts'],
      verification: ['实际Prisma生成模型和复用ClientAuthSession/WorkspaceContextService的repository源码与测试类型检查'], effects
    }]
  },
  'IT-045': {
    title: '[IT-045/S1] 邮箱与手机号登录表单组件', prerequisites: [prerequisite],
    steps: [{
      id: 'login-form-validation-and-controlled-lifecycle', kind: 'node-test',
      command: [process.execPath, '--test', '--test-reporter=' + reporter, 'apps/web/app/ai-itrade/_components/login-form/login-form.test.mjs'],
      files: ['apps/web/app/ai-itrade/_components/login-form/login-form.tsx', 'apps/web/app/ai-itrade/_components/login-form/model.ts'],
      testFiles: ['apps/web/app/ai-itrade/_components/login-form/login-form.test.mjs'],
      verification: ['真实表单model与ReactSSR：邮箱/国际号码、原样密码、受控切换、pending防重、失败恢复/迟到结果、错误脱敏与不创建会话'], effects
    }, {
      id: 'login-form-strict-types', kind: 'check',
      command: ['pnpm', 'exec', 'tsc', '--noEmit', '-p', 'apps/web/app/ai-itrade/_components/login-form/tsconfig.fixture.json'],
      files: ['apps/web/app/ai-itrade/_components/login-form/tsconfig.fixture.json'],
      verification: ['表单组件与真实contracts严格局部类型检查'], effects
    }]
  },
  'IT-005': {
    title: '[IT-005/S1] 企业范围规则和单测', prerequisites: [prerequisite],
    steps: [{
      id: 'enterprise-scope-role-record-and-rejection-matrix', kind: 'check',
      command: ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register', 'src/plugins/ai-itrade/enterprise-scope/enterprise-scope.test.ts'],
      files: ['apps/api/src/plugins/ai-itrade/enterprise-scope/enterprise-scope.ts', 'apps/api/src/plugins/ai-itrade/enterprise-scope/types.ts', 'apps/api/src/plugins/ai-itrade/enterprise-scope/enterprise-scope.test.ts'],
      verification: ['真实291项三角色/显式跨企业/运营本企业/普通本人或分派/独立读写导出/伪造失效矛盾拒绝/不可变确定性；纯规则不冒充真实企业映射'], effects
    }, {
      id: 'enterprise-scope-api-strict-types', kind: 'check',
      command: ['pnpm', '--filter', '@aij/api', 'typecheck'],
      files: ['apps/api/tsconfig.json', 'apps/api/tsconfig.test.json'],
      verification: ['纯规则及目标测试接入实际API源码/测试类型检查'], effects
    }]
  },
  'IT-010': {
    title: '[IT-010/S1] 客户端主壳组件', prerequisites: [prerequisite],
    steps: [{
      id: 'client-shell-authorized-input-and-disclosure', kind: 'node-test',
      command: [process.execPath, '--test', '--test-reporter=' + reporter, 'apps/web/app/ai-itrade/_components/shell/shell.test.cjs'],
      files: ['apps/web/app/ai-itrade/_components/shell/ITradeShell.tsx', 'apps/web/app/ai-itrade/_components/shell/model.ts'],
      testFiles: ['apps/web/app/ai-itrade/_components/shell/shell.test.cjs'],
      verification: ['客户端冻结主壳、授权导航与旧数据隔离、受控范围/回调、浮层Escape与焦点、合成8菜单不路由'], effects
    }, {
      id: 'client-shell-strict-types', kind: 'check',
      command: ['pnpm', 'exec', 'tsc', '-p', 'apps/web/app/ai-itrade/_components/shell/typecheck.json', '--noEmit'],
      files: ['apps/web/app/ai-itrade/_components/shell/typecheck.json'],
      verification: ['主壳与真实contracts严格局部类型检查'], effects
    }]
  },
  'IT-038': {
    title: '[IT-038/S1] Admin 项目概览组件', prerequisites: [prerequisite],
    steps: [{
      id: 'admin-overview-component-states', kind: 'node-test',
      command: [process.execPath, '--test', '--test-reporter=' + reporter, 'apps/web/app/ai-itrade/_components/admin-overview/admin-overview.test.mjs'],
      files: ['apps/web/app/ai-itrade/_components/admin-overview/admin-overview.tsx', 'apps/web/app/ai-itrade/_components/admin-overview/model.ts'],
      testFiles: ['apps/web/app/ai-itrade/_components/admin-overview/admin-overview.test.mjs'],
      verification: ['Admin冻结概览、null/0语义、受限/403/503/加载/上下文切换清除旧数据、合成标记与获准动作'], effects
    }, {
      id: 'admin-overview-strict-types', kind: 'check',
      command: ['pnpm', 'exec', 'tsc', '--project', 'apps/web/app/ai-itrade/_components/admin-overview/tsconfig.json'],
      files: ['apps/web/app/ai-itrade/_components/admin-overview/tsconfig.json'],
      verification: ['概览与真实contracts严格局部类型检查'], effects
    }]
  },
  'IT-004': {
    title: '[IT-004] 打通集成测试与首条启动取证',
    prerequisites: [prerequisite, {
      id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'],
      files: ['scripts/ai-itrade/test-config.mjs', 'scripts/ai-itrade/test-database.mjs'],
      verification: ['独立ai_itrade_test实际身份、专用loopback端口与容器/卷归属'], effects: testEffects
    }],
    steps: [{
      id: 'live-dual-host-session-and-correlated-audit', kind: 'check',
      command: [process.execPath, 'scripts/verification/itrade/dual-smoke.mjs'],
      files: ['scripts/verification/itrade/dual-smoke.mjs', 'scripts/ai-itrade/test-host.mjs'],
      verification: ['自有服务存活/健康/就绪200、双入口200、真实合成Admin授权菜单/客户端Cookie登录与context、匿名401/越权403、服务端关联审计和脱敏请求轨迹'], effects: testEffects
    }]
  },
  'IT-002': {
    title: '[IT-002] 装配 AI-iTrade 插件与两个入口',
    prerequisites: [prerequisite, {
      id: 'patched-next-and-real-plugin',
      command: [process.execPath, 'scripts/verification/itrade/host-check.mjs'],
      files: ['package.json', 'apps/web/package.json', 'pnpm-lock.yaml', 'apps/api/src/plugin-runtime/trusted-plugins.ts', 'packages/contracts/src/ai-itrade.ts'],
      verification: ['Next及eslint-config-next精确16.4.5且安装/lock一致；真实插件实现与合同存在'], effects
    }, {
      id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'],
      files: ['scripts/ai-itrade/test-config.mjs', 'scripts/ai-itrade/test-database.mjs', 'scripts/ai-itrade/test-seed.mjs', 'scripts/ai-itrade/test-host.mjs'],
      verification: ['仅AI-iTrade本地Unix Docker、标记容器与卷、127.0.0.1:55440和实际ai_itrade_test数据库/连接身份；不接受Foundation或其他环境'], effects: testEffects
    }],
    steps: [{
      id: 'host-manifest-and-resource-regression', kind: 'node-test',
      command: [process.execPath, '--test', '--test-reporter=' + reporter, 'scripts/verification/itrade/host-adapters.test.mjs', 'scripts/verification/itrade/host-resources.test.mjs', 'scripts/verification/plugin-manifest.test.mjs'],
      files: ['apps/api/src/plugins/ai-itrade/ai-itrade-plugin.ts', 'apps/api/src/plugin-runtime/plugin-lifecycle.service.ts'],
      testFiles: ['scripts/verification/itrade/host-adapters.test.mjs', 'scripts/verification/itrade/host-resources.test.mjs', 'scripts/verification/plugin-manifest.test.mjs'],
      verification: ['单一catalog/精确路由、真实适配器、幂等冲突和无自动授权模型；不冒充PG验收'], effects
    }, {
      id: 'real-nest-identity-rejection', kind: 'check',
      command: ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register', 'test/ai-itrade-host.test.ts'],
      files: ['apps/api/test/ai-itrade-host.test.ts'],
      verification: ['真实临时Nest；未装载404、缺配置503、真实AIJ guard缺/坏/跨产品会话401矩阵；无DB成功声明'],
      effects: { ...effects, services: ['owned ephemeral loopback Nest API:port0'] }
    }, {
      id: 'real-next-nest-entry-smoke', kind: 'check',
      command: [process.execPath, 'scripts/verification/itrade/host-web-smoke.mjs'],
      files: ['scripts/verification/itrade/host-web-smoke.mjs', 'apps/web/app/admin/plugins/ai-itrade/page.tsx', 'apps/web/app/ai-itrade/page.tsx'],
      verification: ['修复版Next/Nest实际两入口200；失败关闭模式，临时服务关闭；不认证数据库与登录成功'],
      timeoutMs: 180000,
      effects: { writes: ['.artifacts/', 'apps/web/.next-af-it002/', 'apps/web/next-env.d.ts', 'apps/web/tsconfig.json'], services: ['owned ephemeral loopback Next/Nest API:port0'], testDatabase: false, uniqueWriter: true }
    }, {
      id: 'test-target-rejection-regression', kind: 'node-test',
      command: [process.execPath, '--test', '--test-reporter=' + reporter, 'scripts/verification/itrade/test-target.test.mjs'],
      files: ['scripts/ai-itrade/test-config.mjs'], testFiles: ['scripts/verification/itrade/test-target.test.mjs'],
      verification: ['在连接前拒绝非test、Foundation/foreign、错误端口/用户/数据库及越界凭据路径'], effects
    }, {
      id: 'real-project-database-session-and-menu', kind: 'check',
      command: [process.execPath, 'scripts/verification/itrade/real-acceptance.mjs'],
      files: ['scripts/verification/itrade/real-acceptance.mjs'],
      verification: ['真实test库就绪、AIJ Admin授权菜单、客户端会话/范围、匿名401、无权403、跨产品拒绝、持久化启停/菜单隐藏、关联审计'], effects: testEffects
    }, {
      id: 'real-pg-plugin-resource-transactions', kind: 'check',
      command: [process.execPath, 'scripts/verification/itrade/pg-resources.mjs'], files: ['scripts/verification/itrade/pg-resources.mjs'],
      verification: ['真实PG冲突拒绝/停用删除隐藏不复活、迟到冲突事务回滚、双连接跨项目并发单一资源且无自动授权'], effects: testEffects
    }]
  },
  'IT-003': {
    title: '[IT-003] 冻结原型版本和需求验收映射',
    prerequisites: [prerequisite],
    steps: [{
      id: 'frozen-materials-and-complete-trace', kind: 'check',
      command: [process.execPath, 'scripts/verification/itrade/freeze-check.mjs'],
      files: ['scripts/verification/itrade/freeze-check.mjs', 'docs/ai-itrade/baseline/manifest.json', 'docs/ai-itrade/baseline/requirements-acceptance-map.md', 'docs/ai-itrade/execution/IT-003-freeze.md'],
      verification: ['四原件与派生映射hash、70条需求追踪无遗漏重复、两端页面和脚本语法真实核对；不认证功能通过'], effects
    }]
  },
  'IT-001': {
    title: '[IT-001] 确认 AIJ 底座基线和可用宿主能力',
    prerequisites: [prerequisite],
    steps: [{
      id: 'audited-host-baseline', kind: 'check',
      command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'IT-001'],
      files: ['docs/ai-itrade/execution/IT-001-baseline.md', 'docs/ai-itrade/execution/IT-001-baseline-evidence.md'],
      verification: ['核验报告源码引用存在、原始材料校验一致、隔离与缺口已记录；PASS仅指审计交付，非双端冒烟'], effects
    }, {
      id: 'closed-task-registry-regression', kind: 'node-test',
      command: [process.execPath, '--test', '--test-reporter=' + reporter, 'scripts/verification/runner.test.mjs'],
      files: ['scripts/verification/runner.mjs'], testFiles: ['scripts/verification/runner.test.mjs'],
      verification: ['IT编号不能绕过注册、前置、退出码或命令约束；保留AF验证器回归'], effects
    }]
  }
};
