const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const environment = { id: 'node-and-pinned-package-manager', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'], files: ['package.json', 'pnpm-lock.yaml'], verification: ['Node24及锁定pnpm；业务仓独立安装'], effects };
const step = (id, command, files, verification) => ({ id, kind: 'check', command, files, verification: [verification], effects });
export const b7Registration = {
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
