const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const live = { writes: ['.artifacts/itrade-test/', '.local-data/ai-itrade/test/'], services: ['owned API:127.0.0.1:4776', 'owned PostgreSQL:127.0.0.1:55440'], testDatabase: true, uniqueWriter: true };
const step = (id, command, files, verification, actualEffects = effects) => ({ id, kind: 'check', command, files, verification: [verification], effects: actualEffects, ...(actualEffects === live ? { timeoutMs: 300000 } : {}) });
export const b7ReportRegistration = {
  'IT-024-B': {
    title: 'IT-B7-C 企业贸易文档人工复核报告与历史导出闭环',
    prerequisites: [
      { id: 'node-and-pinned-package-manager', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'], files: ['package.json', 'pnpm-lock.yaml'], verification: ['Node24/锁定pnpm，184仅组件样式隔离修复'], effects },
      { id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'], files: ['scripts/ai-itrade/test-database.mjs'], verification: ['原本项目测试库身份/容器/卷；只重验页面，不重复模型或迁移'], effects: live }
    ],
    steps: [
      step('report-web-regression-after-layout-repair', [process.execPath, '--test', 'apps/web/app/ai-itrade/_components/trade-workbench/trade-reports.test.mjs', 'apps/web/app/ai-itrade/_components/trade-workbench/trade-documents.test.mjs', 'apps/web/app/ai-itrade/_components/trade-workbench/trade-workbench.test.mjs', 'apps/web/app/ai-itrade/_host/side-effect-fence.test.mjs'], ['apps/web/app/ai-itrade/_components/trade-workbench/trade-workbench.module.css'], '45报告/文档/围栏回归；未变API及682真实HTTP复用IT-024-A/run-eK2C44'),
      step('report-layout-full-web-types', ['pnpm', '--filter', '@aij/web', 'typecheck'], ['apps/web/app/ai-itrade/_components/trade-workbench/trade-reports-panel.tsx'], '完整Web类型'),
      step('actual-report-facts-and-both-responsive-pages', [process.execPath, 'scripts/ai-itrade/verify-b7-layout.mjs', '--execute'], ['scripts/ai-itrade/verify-b7-layout.mjs'], '原生1440/390、报告每个事实行占满自己的单列、无溢出/有界步骤滚动、键盘、重登后的历史重读及截图', live),
      step('report-layout-scoped-check', ['pnpm', 'exec', 'eslint', 'scripts/ai-itrade/verify-b7-layout.mjs', 'scripts/verification/itrade/b7-report-registration.mjs', '--max-warnings=0'], ['apps/web/app/ai-itrade/_components/trade-workbench/trade-workbench.module.css'], '修复度量脚本及登记定向lint；CSS局部隔离不修改全局样式')
    ]
  },
  'IT-024-A': {
    title: 'IT-B7-C 企业贸易文档人工复核报告与历史导出闭环',
    prerequisites: [
      { id: 'node-and-pinned-package-manager', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'], files: ['package.json', 'pnpm-lock.yaml'], verification: ['Node24及锁定pnpm，独立业务仓安装'], effects },
      { id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'], files: ['scripts/ai-itrade/test-database.mjs'], verification: ['仅55440/ai_itrade_test，实际身份/容器/卷，逐次写入保护'], effects: live }
    ],
    steps: [
      step('manual-report-service-targets', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register', 'src/plugins/ai-itrade/trade-reports/trade-reports.test.ts'], ['apps/api/src/plugins/ai-itrade/trade-reports/trade-reports.service.ts'], '13目标：旧服务器版本快照/幂等/可信企业与FileAsset引用/不可变历史/原审计提交前零字节'),
      step('manual-report-web-and-document-regression', [process.execPath, '--test', 'apps/web/app/ai-itrade/_components/trade-workbench/trade-reports.test.mjs', 'apps/web/app/ai-itrade/_components/trade-workbench/trade-documents.test.mjs', 'apps/web/app/ai-itrade/_components/trade-workbench/trade-workbench.test.mjs', 'apps/web/app/ai-itrade/_host/side-effect-fence.test.mjs'], ['apps/web/app/ai-itrade/_components/trade-workbench/reports-model.ts'], '真实等待失败/只读/空/取消/迟到导出、B6文档与原受控组件回归；测试模拟不冒充浏览器'),
      step('report-full-api-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], ['apps/api/src/plugins/ai-itrade/ai-itrade-runtime.module.ts'], '完整API源码及测试类型'),
      step('report-full-web-types', ['pnpm', '--filter', '@aij/web', 'typecheck'], ['apps/web/app/ai-itrade/_host/trade-reports-api.ts'], '完整Web类型及原SDK/下载receipt宿主装配'),
      step('report-real-http-pg-audit', [process.execPath, 'scripts/verification/itrade/b7-trade-reports-http.mjs', '--execute'], ['scripts/verification/itrade/b7-trade-reports-http.mjs'], '真实两企业三角色/旧版本不可变快照/幂等/JSON字节/重登/401/403/404/DTO400/撤权停用/故障回滚与每请求一条原关联审计；PG不可变23514', live),
      step('report-scoped-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/plugins/ai-itrade/trade-reports', 'apps/web/app/ai-itrade/_components/trade-workbench', 'apps/web/app/ai-itrade/_host/trade-reports-api.ts', 'apps/web/app/ai-itrade/_host/business-workspace-host.tsx', 'scripts/verification/itrade/b7-trade-reports-http.mjs', 'scripts/verification/itrade/b7-report-registration.mjs', 'scripts/ai-itrade/verify-b7-pages.mjs', 'scripts/ai-itrade/verify-b7-layout.mjs', '--max-warnings=0'], ['apps/api/prisma/migrations/20261128041000_ai_itrade_trade_reports/migration.sql'], '模块/原宿主/验收脚本定向lint；总控SQL审查及重复deploy已通过')
    ]
  }
};
