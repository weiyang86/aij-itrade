import { fileURLToPath } from 'node:url';

const reporter = fileURLToPath(new URL('../reporter.mjs', import.meta.url));
const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const prerequisite = {
  id: 'node-and-pinned-package-manager',
  command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'],
  files: ['package.json', 'pnpm-lock.yaml', 'scripts/verification/itrade/baseline-check.mjs'],
  verification: ['实际Node24、锁定pnpm版本和独立业务安装目录；不连接数据库'], effects
};
export const itradeRegistration = {
  'IT-002': {
    title: '[IT-002] 装配 AI-iTrade 插件与两个入口',
    prerequisites: [prerequisite, {
      id: 'patched-next-and-real-plugin',
      command: [process.execPath, 'scripts/verification/itrade/host-check.mjs'],
      files: ['package.json', 'apps/web/package.json', 'pnpm-lock.yaml', 'apps/api/src/plugin-runtime/trusted-plugins.ts', 'packages/contracts/src/ai-itrade.ts'],
      verification: ['Next及eslint-config-next精确16.4.5且安装/lock一致；真实插件实现与合同存在'], effects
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
