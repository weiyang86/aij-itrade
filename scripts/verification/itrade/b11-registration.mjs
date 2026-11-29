const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const database = { writes: ['.artifacts/itrade-test/'], services: ['owned ai-itrade-test PostgreSQL 127.0.0.1:55440'], testDatabase: true, uniqueWriter: true };
const prerequisite = { id: 'node-and-pinned-package-manager', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'],
  files: ['package.json', 'pnpm-lock.yaml'], verification: ['Node24、锁定pnpm及独立项目依赖'], effects };
const step = (id, command, files, verification, impact = effects) => ({ id, kind: 'check', command, files, verification: [verification], effects: impact });

export const b11Registration = {
  'IT-008-A': {
    title: 'IT-B11-M1 业务审核与知识范围门禁装配', prerequisites: [prerequisite, {
      id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'],
      files: ['scripts/ai-itrade/test-database.mjs', 'scripts/ai-itrade/test-config.mjs'],
      verification: ['实际数据库、连接身份、容器与卷归属保护通过后才运行原owner只读检查'], effects: database,
    }],
    steps: [
      step('b11-review-and-knowledge-original-gate-targets', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '--test-reporter=spec', '-r', 'ts-node/register',
        'src/plugins/ai-itrade/business-access/business-access.test.ts'], ['apps/api/src/plugins/ai-itrade/business-access/business-access.service.ts'],
      '125原Gate目标：显式审核权、原父记录范围、撤权回滚、知识原权限与collection安全；替身不冒充真实模块'),
      step('b11-shared-api-full-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], ['apps/api/src/plugins/ai-itrade/business-access/types.ts'], '完整API与测试类型'),
      step('b11-shared-gate-and-tools-exact-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/plugins/ai-itrade/business-access',
        'apps/api/src/plugins/ai-itrade/entry-audit.ts', 'scripts/ai-itrade/b11-model-accounting.mjs', 'scripts/ai-itrade/b11-resources.mjs',
        'scripts/verification/itrade/b11-registration.mjs', '--max-warnings=0'], ['scripts/verification/itrade/b11-registration.mjs'], '精确总控本片代码lint'),
      step('b11-target-protected-minimal-synthetic-resource-plan', [process.execPath, 'scripts/ai-itrade/b11-resources.mjs', 'plan'],
        ['scripts/ai-itrade/b11-resources.mjs'], '实际DB/容器/卷核验；只计划精确唯一审核者与原knowledge权限，不写DB或恢复旧授权', database),
      step('b11-original-budget-and-trace-baseline', [process.execPath, 'scripts/ai-itrade/b11-model-accounting.mjs', '--execute'],
        ['scripts/ai-itrade/b11-model-accounting.mjs'], '只读原Run/Trace/Budget，累计24/32及历史预留保留；无新增模型请求', database),
    ],
  },
};
