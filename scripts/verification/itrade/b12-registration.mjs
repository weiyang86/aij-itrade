const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const database = { writes: ['.artifacts/itrade-test/'], services: ['owned ai-itrade-test PostgreSQL 127.0.0.1:55440'], testDatabase: true, uniqueWriter: true };
const prerequisite = { id: 'node-and-pinned-package-manager', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'],
  files: ['package.json', 'pnpm-lock.yaml'], verification: ['Node24及锁定pnpm独立依赖'], effects };
const target = { id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'],
  files: ['scripts/ai-itrade/test-database.mjs'], verification: ['55440实际身份及容器卷归属'], effects: database };
const step = (id, command, files, v, impact = effects) => ({ id, kind: 'check', command, files, verification: [v], effects: impact });
export const b12Registration = {
  'IT-008-D': { title: 'IT-B12-M1 营销协作原权限门禁装配', prerequisites: [prerequisite, target], steps: [
    step('b12-original-gate-collaboration-targets', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register', 'src/plugins/ai-itrade/business-access/business-access.test.ts'],
      ['apps/api/src/plugins/ai-itrade/business-access/business-access.service.ts'], '原Gate及协作显式assign/operate AND、真实parent、普通用户拒转授、撤权回滚及审计词汇目标；不是业务模块真实验收'),
    step('b12-original-gate-api-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], ['apps/api/src/plugins/ai-itrade/business-access/types.ts'], '完整API及测试类型'),
    step('b12-gate-and-resource-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/plugins/ai-itrade/business-access', 'scripts/ai-itrade/b12-resources.mjs',
      'scripts/verification/itrade/b12-registration.mjs', 'scripts/verification/itrade/registration.mjs', '--max-warnings=0'], ['scripts/ai-itrade/b12-resources.mjs'], '共享改动精确lint'),
    step('b12-target-protected-resource-plan', [process.execPath, 'scripts/ai-itrade/b12-resources.mjs', 'plan'], ['scripts/ai-itrade/b12-resources.mjs'], '原RBAC仅A企业唯一合成维护身份，幂等拒覆盖/恢复旧grant，plan不写DB', database),
  ] },
};
