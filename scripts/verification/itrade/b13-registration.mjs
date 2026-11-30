const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const database = { writes: ['.artifacts/itrade-test/'], services: ['owned ai_itrade_test 127.0.0.1:55440'], testDatabase: true, uniqueWriter: true };
const step = (id, command, files, verification, impact = effects) => ({ id, kind: 'check', command, files, verification: [verification], effects: impact });
export const b13Registration = {
  'IT-008-E': {
    title: 'IT-B13-M1 原知识版本与共享门禁装配',
    prerequisites: [
      { id: 'node-and-pinned-package-manager', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'],
        files: ['package.json', 'pnpm-lock.yaml'], verification: ['Node24/锁定pnpm/独立依赖'], effects },
      { id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'],
        files: ['scripts/ai-itrade/test-database.mjs'], verification: ['实际55440身份/容器/卷归属'], effects: database },
    ],
    steps: [
      step('b13-original-selected-source-owner-and-runtime', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register',
        'src/plugins/aij-ai/knowledge-application/owner.test.ts', 'src/plugins/ai-itrade/enterprise-knowledge-runtime/runtime.test.ts'],
        ['apps/api/src/plugins/aij-ai/knowledge-application/owner.ts', 'apps/api/src/plugins/ai-itrade/enterprise-knowledge-runtime/enterprise-knowledge-runtime.service.ts'],
        '原owner准确单源版本/无其他命中泄漏/幂等来源冲突/原保留期与审计回滚/三阶段运行，端口替身不是HTTP或真实模型'),
      step('b13-shared-api-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], ['apps/api/src/plugins/ai-itrade/enterprise-knowledge-owner.bridge.ts'], '完整API及测试类型'),
      step('b13-shared-owner-and-budget-lint', ['pnpm', 'exec', 'eslint',
        'apps/api/src/plugins/aij-ai/knowledge-application/owner.ts', 'apps/api/src/plugins/aij-ai/knowledge-application/owner.test.ts',
        'apps/api/src/plugins/ai-itrade/enterprise-knowledge-owner.bridge.ts', 'apps/api/src/plugins/ai-itrade/enterprise-knowledge-runtime',
        'scripts/ai-itrade/b13-model-configuration.mjs', 'scripts/verification/itrade/b13-registration.mjs', 'scripts/verification/itrade/registration.mjs', '--max-warnings=0'],
        ['scripts/verification/itrade/b13-registration.mjs'], '原owner、桥接和受控预算工具精确lint'),
      step('b13-original-model-budget-read-plan', [process.execPath, 'scripts/ai-itrade/b13-model-configuration.mjs', 'plan'],
        ['scripts/ai-itrade/b13-model-configuration.mjs'], '只读原预算/历史unknown，按开工实际槽+8且≤44受控方案，原1元及新增0.15元硬限；不发模型', database),
    ],
  },
};
