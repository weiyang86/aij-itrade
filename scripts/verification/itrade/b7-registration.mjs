const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const live = { writes: ['.artifacts/itrade-test/', '.local-data/ai-itrade/test/'], services: ['owned AI-iTrade API:127.0.0.1:4776', 'owned test PostgreSQL:127.0.0.1:55440', 'authorized synthetic-only model, bounded original budget'], testDatabase: true, uniqueWriter: true };
const environment = { id: 'node-and-pinned-package-manager', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'], files: ['package.json', 'pnpm-lock.yaml'], verification: ['Node24及锁定pnpm；业务仓独立安装'], effects };
const step = (id, command, files, verification, actualEffects = effects) => ({ id, kind: 'check', command, files, verification: [verification], effects: actualEffects });
export const b7Registration = {
  'IT-018-D': {
    title: 'IT-B7-B AI营销文案生成与结果版本完整闭环',
    prerequisites: [environment, { id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'], files: ['scripts/ai-itrade/test-database.mjs'], verification: ['仅本项目55440测试库；权限负向样例逐次保护并精确恢复，不重复收费生成'], effects: live }],
    steps: [
      step('generation-model-permission-and-prior-client-targets', [process.execPath, '--test', 'apps/web/app/ai-itrade/_components/marketing-workbench/marketing-generation.test.mjs', 'apps/web/app/ai-itrade/_components/marketing-workbench/marketing-tasks.test.mjs', 'apps/web/app/ai-itrade/_components/marketing-workbench/marketing-workbench.test.mjs', 'apps/web/app/ai-itrade/_host/side-effect-fence.test.mjs'], ['apps/web/app/ai-itrade/_components/marketing-workbench/marketing-generation-state.ts'], '48目标含原模型execute/read的独立UI控制、撤权不抹审阅、原任务与下载围栏；未变API及真实模型复用IT-018-C/run-IIjjcz'),
      step('generation-permission-full-web-types', ['pnpm', '--filter', '@aij/web', 'typecheck'], ['apps/web/app/ai-itrade/_host/business-workspace-host.tsx'], '完整Web类型，权限只来自原服务端host.permissions'),
      step('generation-original-permission-real-ui-and-api', [process.execPath, 'scripts/ai-itrade/verify-b7-model-permissions.mjs', '--execute'], ['scripts/ai-itrade/verify-b7-model-permissions.mjs'], '真实撤原执行grant后页面禁用且审阅保留、专用合成任务API403、原Run/预算数量不增；精确恢复后继续审阅，不点生成、供应商请求0', live),
      step('generation-permission-scoped-lint', ['pnpm', 'exec', 'eslint', 'apps/web/app/ai-itrade/_components/marketing-workbench', 'apps/web/app/ai-itrade/_host/business-workspace-host.tsx', 'scripts/ai-itrade/verify-b7-model-permissions.mjs', 'scripts/verification/itrade/b7-registration.mjs', '--max-warnings=0'], ['apps/web/app/ai-itrade/_components/marketing-workbench/marketing-generation-panel.tsx'], '必要UI权限修复和真实拒绝验收定向lint')
    ]
  },
  'IT-018-C': {
    title: 'IT-B7-B AI营销文案生成与结果版本完整闭环',
    prerequisites: [environment, { id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'], files: ['scripts/ai-itrade/test-database.mjs'], verification: ['仅55440/ai_itrade_test及本项目身份/容器/卷；每次写入和HTTP前重新保护'], effects: live }],
    steps: [
      step('generation-service-targets', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register', 'src/plugins/ai-itrade/marketing-generation/marketing-generation.test.ts'], ['apps/api/src/plugins/ai-itrade/marketing-generation/marketing-generation.service.ts'], '原模型owner合同、源版本/幂等/403/409、不确定结果保留及事务审计目标；替身不冒充模型实测'),
      step('generation-client-and-b6-regression', [process.execPath, '--test', 'apps/web/app/ai-itrade/_components/marketing-workbench/marketing-generation.test.mjs', 'apps/web/app/ai-itrade/_components/marketing-workbench/marketing-tasks.test.mjs', 'apps/web/app/ai-itrade/_components/marketing-workbench/marketing-workbench.test.mjs', 'apps/web/app/ai-itrade/_host/side-effect-fence.test.mjs'], ['apps/web/app/ai-itrade/_components/marketing-workbench/marketing-generation-state.ts'], '真实等待/失败/版本编辑/冲突/未知结果不得自动重发、旧响应和原下载围栏回归'),
      step('generation-full-api-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], ['apps/api/src/plugins/ai-itrade/ai-itrade-runtime.module.ts'], '完整API源码及测试类型'),
      step('generation-full-web-types', ['pnpm', '--filter', '@aij/web', 'typecheck'], ['apps/web/app/ai-itrade/_host/business-workspace-host.tsx'], '完整Web类型及原宿主SDK装配'),
      step('generation-real-provider-and-http', [process.execPath, 'scripts/verification/itrade/marketing-generation-http.mjs', '--execute'], ['scripts/verification/itrade/marketing-generation-http.mjs'], '三次真实供应商调用与原Trace用量；审阅/版本/准确导出/重登，跨企业用户/撤权停用/401/403/409/审计故障回滚；实际金额未报告时不得填0', live),
      step('generation-scoped-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/plugins/ai-itrade/marketing-generation', 'apps/web/app/ai-itrade/_components/marketing-workbench', 'apps/web/app/ai-itrade/_host/business-workspace-host.tsx', 'scripts/verification/itrade/marketing-generation-http.mjs', 'scripts/verification/itrade/b7-registration.mjs', '--max-warnings=0'], ['apps/api/prisma/migrations/20261128040000_ai_itrade_marketing_generation/migration.sql'], '模块、共享宿主、正式登记及真实验收定向lint；SQL由总控审查/目标保护执行两次')
    ]
  },
  'IT-011-A': {
    title: 'IT-B7-A 复用AIJ模型执行链的营销业务桥接', prerequisites: [environment],
    steps: [
      step('fixed-agent-original-owner-bridge-targets', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register', 'src/plugins/ai-itrade/model-execution/marketing-model.test.ts', 'src/plugins/aij-ai/ai-center-request-limit.test.ts', 'src/plugins/aij-ai/ai-center-private-agents.test.ts'],
        ['apps/api/src/plugins/ai-itrade/model-execution/marketing-model.service.ts', 'apps/api/src/plugins/aij-ai/ai-center-budget.service.ts', 'apps/api/src/plugins/aij-ai/ai-center-private-agents.ts'],
        '固定Agent/原submit-read/幂等/活跃job/Trace实际投影的目标测试；原预算预留20上限、私有路由和同admission冻结snapshot；模拟测试不冒充真实模型'),
      step('original-business-gate-child-event-regression', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register', 'src/plugins/ai-itrade/business-access/business-access.test.ts'],
        ['apps/api/src/plugins/ai-itrade/business-access/business-access.service.ts'], 'B6原会话/企业/角色/记录/事务审计的100项目标回归，保留旧事件限制'),
      step('bridge-full-api-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], ['apps/api/src/plugins/ai-itrade/ai-itrade-runtime.module.ts'], '完整API源码和测试类型，原owner延迟取用不破坏配置宿主'),
      step('bridge-owner-assembly-scoped-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/plugins/ai-itrade/model-execution', 'apps/api/src/plugins/ai-itrade/ai-itrade-runtime.module.ts', 'apps/api/src/plugins/ai-itrade/business-access/business-access.service.ts', 'apps/api/src/plugins/ai-itrade/ai-itrade-exception.filter.ts', 'apps/api/src/plugins/aij-ai/ai-center-budget.service.ts', 'apps/api/src/plugins/aij-ai/ai-center-request-limit.test.ts', 'apps/api/src/plugins/aij-ai/ai-center-private-agents.ts', 'apps/api/src/plugins/aij-ai/ai-center-private-agents.test.ts', 'apps/api/src/plugins/aij-ai/ai-center-run.service.ts', 'apps/api/src/plugins/aij-ai/ai-center-client.controller.ts', 'scripts/ai-itrade/model-test-configuration.mjs', 'scripts/verification/itrade/b7-registration.mjs', '--max-warnings=0'],
        ['scripts/ai-itrade/model-test-configuration.mjs'], '桥接、原AI owner最小保护和总控私有配置入口定向lint；不打印凭据')
    ]
  }
};
