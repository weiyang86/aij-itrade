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
