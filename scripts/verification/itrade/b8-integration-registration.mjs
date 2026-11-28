const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const live = { writes: ['.artifacts/itrade-test/', '.local-data/ai-itrade/test/'], services: ['owned API:127.0.0.1:4776', 'owned Web:127.0.0.1:4775', 'owned PostgreSQL:127.0.0.1:55440'], testDatabase: true, uniqueWriter: true };
const step = (id, command, files, verification, actual = effects) => ({ id, kind: 'check', command, files, verification: [verification], effects: actual, ...(actual === live ? { timeoutMs: 300000 } : {}) });
export const b8IntegrationRegistration = {
  'IT-004-D': {
    title: 'IT-B8-M 客户端模块宿主与串行集成验收',
    prerequisites: [
      { id: 'node-and-pinned-package-manager', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'], files: ['package.json', 'pnpm-lock.yaml'], verification: ['Node24/锁定pnpm，原Foundation只读且业务独立依赖'], effects },
      { id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'], files: ['scripts/ai-itrade/test-database.mjs'], verification: ['仅55440/ai_itrade_test原身份/容器/卷，真实HTTP逐次复检'], effects: live },
    ],
    steps: [
      step('shared-parent-scope-and-enterprise-regression', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register', 'src/plugins/ai-itrade/business-access/business-access.test.ts', 'src/plugins/ai-itrade/enterprise-context/enterprise-context.test.ts'], ['apps/api/src/plugins/ai-itrade/business-access/business-access.service.ts', 'apps/api/src/plugins/ai-itrade/enterprise-service.ts'], '原grant/本人分派/重检/真实parent与早期审计范围、识别execute/read撤权及企业上下文目标'),
      step('integrated-full-api-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], ['apps/api/src/app.module.ts', 'apps/api/src/plugins/aij-notification/in-app-owner.adapter.ts'], '最终完整API源码/测试类型，唯一原owner延迟装配'),
      step('integrated-full-web-types', ['pnpm', '--filter', '@aij/web', 'typecheck'], ['apps/web/app/ai-itrade/_host/business-workspace-host.tsx'], '最终完整Web类型、受控props/原SDK/sessionKey/fence/授权导航'),
      step('all-b8-owned-code-scoped-lint', [process.execPath, 'scripts/verification/itrade/b8-scoped-lint.mjs'], ['scripts/verification/itrade/b8-scoped-lint.mjs'], '从本批冻结起点精确收集代码范围，一次定向lint，不重复全库build'),
      step('trade-real-source-review-report-rejections-no-new-model', [process.execPath, 'scripts/verification/itrade/b8-trade-recognition/main.mjs', '--execute'], ['scripts/verification/itrade/b8-trade-recognition/main.mjs'], '原三类型真实Run无新模型重放、源quote/UTF16/人工版本/v2报告/下载、401/403/跨范围/撤权停用/故障回滚与CID', live),
      step('campaign-real-saved-version-and-rejection-matrix', [process.execPath, 'scripts/verification/itrade/b8-campaigns/main.mjs', '--execute', '--enable-fixture-mutations', '--enable-audit-fault'], ['scripts/verification/itrade/b8-campaigns/runtime.mjs'], '原三角色两企业已保存营销来源→草稿/版本/历史/重登，幂等/409/原审计/拒绝/回滚及零模型新增', live),
      step('legacy-v1-real-http-byte-compatibility', [process.execPath, 'scripts/verification/itrade/b8-report-compat.mjs', '--execute'], ['scripts/verification/itrade/b8-report-compat.mjs'], 'B7冻结formatter与当前真实HTTP旧v1下载字节SHA一致，持久快照不变', live),
      step('trade-native-workflow-no-new-model', [process.execPath, 'scripts/ai-itrade/verify-b8-trade-pages.mjs', '--execute'], ['scripts/ai-itrade/verify-b8-trade-pages.mjs'], '原生真实识别/人工更正/报告重读、1440/390无溢出/键盘；复用已保存Run不付费；不确定Run历史保留', live),
      step('campaign-inbox-native-and-real-logout-relogin', [process.execPath, 'scripts/ai-itrade/verify-b8-module-pages.mjs', '--execute'], ['scripts/ai-itrade/verify-b8-module-pages.mjs'], '活动真实保存来源/v2/不可变历史、本人消息已读，真实退出重登后恢复三模块、授权报告原生下载与1440/390；Inbox两跨项目未测不反填Done', live),
    ]
  }
};
