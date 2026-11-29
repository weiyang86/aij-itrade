const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const database = { writes: ['.artifacts/itrade-test/'], services: ['owned ai-itrade-test PostgreSQL 127.0.0.1:55440'], testDatabase: true, uniqueWriter: true };
const prerequisite = { id: 'node-and-pinned-package-manager', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'],
  files: ['package.json', 'pnpm-lock.yaml'], verification: ['Node24及锁定pnpm独立依赖'], effects };
const target = { id: 'test-database-target', command: [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'],
  files: ['scripts/ai-itrade/test-database.mjs'], verification: ['55440实际身份及容器卷归属'], effects: database };
const step = (id, command, files, v, impact = effects) => ({ id, kind: 'check', command, files, verification: [v], effects: impact });
const businessEvidence = () => step('b12-real-business-http-sql-and-original-audit', [process.execPath, 'scripts/verification/itrade/b12-evidence.mjs', 'business'],
  ['scripts/ai-itrade/b12-business-acceptance.mjs'], '真实分派/派生读写/重登/撤销、三窗口八项及两新增独立SQL复算；重读证据不重放写入，原生页面另验');
export const b12Registration = {
  'IT-031-A': { title: 'IT-B12-A 营销任务协作分派与撤销闭环', prerequisites: [prerequisite, target], steps: [
    step('b12-collaboration-original-gate-and-service', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register',
      'src/plugins/ai-itrade/business-access/business-access.test.ts', 'src/plugins/ai-itrade/marketing-collaboration/collaboration.test.ts',
      'src/plugins/ai-itrade/marketing-tasks/marketing-tasks.test.ts'], ['apps/api/src/plugins/ai-itrade/marketing-collaboration/collaboration.service.ts'], '原权限AND/CAS/严格字段/事务端口目标及导出拒绝无附件头'),
    step('b12-collaboration-ui-targets', [process.execPath, '--test', 'apps/web/app/ai-itrade/_components/marketing-collaboration/collaboration.test.mjs'],
      ['apps/web/app/ai-itrade/_components/marketing-collaboration/panel.tsx'], '协作状态/范围提示/身份fence/冲突与失效撤销目标'), businessEvidence(),
  ] },
  'IT-031-B': { title: 'IT-B12-B 当前企业八项真实业务处理概览', prerequisites: [prerequisite, target], steps: [
    step('b12-eight-metrics-v1-and-question-compatibility', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register',
      'src/plugins/ai-itrade/business-overview/business-overview.test.ts', 'src/plugins/ai-itrade/business-overview-extension/business-overview-v2.test.ts',
      'src/plugins/ai-itrade/business-overview.controller.test.ts', 'src/plugins/ai-itrade/question-runtime/overview-snapshot.test.ts'],
      ['apps/api/src/plugins/ai-itrade/business-overview-extension/metrics.ts'], '原六项/八项/旧五问/严格v=2路由与范围目标'),
    step('b12-eight-metrics-ui-and-deep-links', [process.execPath, '--test',
      'apps/web/app/ai-itrade/_components/business-overview/business-overview.test.mjs',
      'apps/web/app/ai-itrade/_components/business-overview-extension/business-overview-v2.test.mjs',
      'apps/web/app/ai-itrade/_components/campaign-publication/campaign-publication.test.mjs', 'apps/web/app/ai-itrade/_components/leads/leads.test.mjs'],
      ['apps/web/app/ai-itrade/_components/business-overview-extension/model.ts'], 'v1/v2 schema、精确实际深链、卸载及旧响应保护'), businessEvidence(),
  ] },
  'IT-004-L': { title: 'IT-B12-M 共享权限装配与串行集成验收', prerequisites: [prerequisite, target], steps: [
    step('b12-shared-full-api-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], ['apps/api/src/plugins/ai-itrade/ai-itrade-runtime.module.ts'], '完整API及测试类型'),
    step('b12-shared-full-web-types', ['pnpm', '--filter', '@aij/web', 'typecheck'], ['apps/web/app/ai-itrade/_host/business-workspace-host.tsx'], '完整Web类型'),
    step('b12-shared-targeted-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/plugins/ai-itrade/marketing-collaboration',
      'apps/api/src/plugins/ai-itrade/marketing-tasks', 'apps/api/src/plugins/ai-itrade/business-overview', 'apps/api/src/plugins/ai-itrade/business-overview-extension',
      'apps/api/src/plugins/ai-itrade/business-overview.controller.ts', 'apps/api/src/plugins/ai-itrade/business-overview.controller.test.ts',
      'apps/api/src/plugins/ai-itrade/ai-itrade-runtime.module.ts', 'apps/api/src/plugins/ai-itrade/enterprise-service.ts',
      'apps/web/app/ai-itrade/_components/marketing-collaboration', 'apps/web/app/ai-itrade/_components/business-overview',
      'apps/web/app/ai-itrade/_components/business-overview-extension', 'apps/web/app/ai-itrade/_components/campaign-publication',
      'apps/web/app/ai-itrade/_components/leads', 'apps/web/app/ai-itrade/_host/business-workspace-host.tsx',
      'apps/web/app/ai-itrade/_host/marketing-collaboration-host.tsx', 'apps/web/app/ai-itrade/marketing-collaboration', 'apps/web/app/ai-itrade/campaigns/page.tsx',
      'scripts/ai-itrade/b12-business-acceptance.mjs', 'scripts/ai-itrade/b12-model-configuration.mjs', 'scripts/verification/itrade/b12-registration.mjs',
      'scripts/verification/itrade/b12-evidence.mjs', '--max-warnings=0'], ['scripts/verification/itrade/b12-registration.mjs'], '共享及候选精确lint'),
    step('b12-model-readonly-budget-plan', [process.execPath, 'scripts/ai-itrade/b12-model-configuration.mjs', 'plan'],
      ['scripts/ai-itrade/b12-model-configuration.mjs'], '只读原预算、历史unknown、定向请求cap方案/每次最坏预留准入；不发模型', database),
    businessEvidence(),
  ] },
  'IT-008-D': { title: 'IT-B12-M1 营销协作原权限门禁装配', prerequisites: [prerequisite, target], steps: [
    step('b12-original-gate-collaboration-targets', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register', 'src/plugins/ai-itrade/business-access/business-access.test.ts'],
      ['apps/api/src/plugins/ai-itrade/business-access/business-access.service.ts'], '原Gate及协作显式assign/operate AND、真实parent、普通用户拒转授、撤权回滚及审计词汇目标；不是业务模块真实验收'),
    step('b12-original-gate-api-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], ['apps/api/src/plugins/ai-itrade/business-access/types.ts'], '完整API及测试类型'),
    step('b12-gate-and-resource-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/plugins/ai-itrade/business-access', 'scripts/ai-itrade/b12-resources.mjs',
      'scripts/verification/itrade/b12-registration.mjs', 'scripts/verification/itrade/registration.mjs', '--max-warnings=0'], ['scripts/ai-itrade/b12-resources.mjs'], '共享改动精确lint'),
    step('b12-target-protected-resource-plan', [process.execPath, 'scripts/ai-itrade/b12-resources.mjs', 'plan'], ['scripts/ai-itrade/b12-resources.mjs'], '原RBAC仅A企业唯一合成维护身份，幂等拒覆盖/恢复旧grant，plan不写DB', database),
  ] },
};
