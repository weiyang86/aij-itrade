const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const environment = { id: 'node-and-pinned-package-manager', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'], files: ['package.json', 'pnpm-lock.yaml'], verification: ['Node24、锁定pnpm10、独立安装'], effects };
const step = (id, command, files, verification, actualEffects = effects) => ({ id, kind: 'check', command, files, verification: [verification], effects: actualEffects });
export const b6Registration = {
  'IT-007-A': {
    title: 'IT-B6-A 邮箱业务路径权限门禁与真实操作范围验收', prerequisites: [environment],
    steps: [
      step('business-access-original-owners-and-transaction-targets', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register', 'src/plugins/ai-itrade/business-access/business-access.test.ts'], ['apps/api/src/plugins/ai-itrade/business-access/business-access.service.ts', 'apps/api/src/plugins/ai-itrade/business-access/business-access.test.ts'], '100目标：原会话/邮箱/Workspace/plugin/124复用，三角色/三动作、成功事务审计与失败回滚、锁序、文件安全404；替身不冒充PG'),
      step('business-access-full-api-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], ['apps/api/src/plugins/ai-itrade/ai-itrade-runtime.module.ts'], '完整API源码与测试类型；已复用原认证而不提前构造其环境'),
      step('business-access-scoped-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/plugins/ai-itrade/business-access', '--max-warnings=0'], ['apps/api/src/plugins/ai-itrade/business-access/index.ts'], '业务门禁目录定向lint')
    ]
  },
};
