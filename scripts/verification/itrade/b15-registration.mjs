const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const check = (id, command, files, verification) => ({ id, kind: 'check', command, files, verification: [verification], effects });
const prerequisites = [check('node-and-pinned-package-manager', [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'],
  ['package.json', 'pnpm-lock.yaml'], 'Actual Node24, pinned pnpm and independent project dependencies')];

export const b15Registration = {
  'IT-040-A': { title: 'IT-B15-B Admin授权企业与关联账号服务台账', prerequisites, steps: [
    check('enterprise-ledger-original-grant-and-wire-contract', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register',
      'src/plugins/ai-itrade/enterprise-ledger/enterprise-ledger.test.ts'], ['apps/api/src/plugins/ai-itrade/enterprise-ledger/enterprise-ledger.test.ts'],
    'Original Foundation grant/session/RBAC ports, actual serializer→frontend validator, account privacy and same-snapshot queries; substitute targets are not HTTP proof'),
    check('enterprise-ledger-ui-state-contract', [process.execPath, '--test', 'apps/web/app/admin/plugins/ai-itrade/_components/enterprise-ledger/enterprise-ledger.test.mjs'],
      ['apps/web/app/admin/plugins/ai-itrade/_components/enterprise-ledger/enterprise-ledger.test.mjs'], 'Pagination/identity/late response/error and original Admin component contracts'),
    check('enterprise-ledger-scoped-web-strict', ['pnpm', 'exec', 'tsc', '-p', 'apps/web/app/admin/plugins/ai-itrade/_components/enterprise-ledger/tsconfig.json'],
      ['apps/web/app/admin/plugins/ai-itrade/_components/enterprise-ledger/tsconfig.json'], 'Strict reusable Admin component types'),
    check('enterprise-ledger-full-api-types', ['pnpm', '--filter', '@aij/api', 'exec', 'tsc', '--noEmit'], ['apps/api/tsconfig.json'], 'Applicable full API types'),
    check('enterprise-ledger-scoped-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/plugins/ai-itrade/enterprise-ledger',
      'apps/web/app/admin/plugins/ai-itrade/_components/enterprise-ledger', '--max-warnings=0'], ['apps/api/src/plugins/ai-itrade/enterprise-ledger/index.ts'], 'Scoped candidate API/UI lint'),
  ] },
  'IT-008-K': { title: 'IT-B15-M1 原owner门禁配置与目录公共装配', prerequisites, steps: [
    check('original-knowledge-owner-and-structured-csv', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register',
      'src/plugins/aij-ai/knowledge-csv-rows.test.ts', 'src/plugins/aij-ai/knowledge-application/owner.test.ts'],
    ['apps/api/src/plugins/aij-ai/knowledge-csv-rows.test.ts', 'apps/api/src/plugins/aij-ai/knowledge-application/owner.test.ts'],
    'Original CSV limits/quoted cells and byte-compatible legacy text; private active author/enterprise/version dedup and live original authorization/audit; not SQL/HTTP proof'),
    check('full-api-types', ['pnpm', '--filter', '@aij/api', 'exec', 'tsc', '--noEmit'], ['apps/api/tsconfig.json'], 'Applicable full API types'),
    check('mounted-host-full-web-types', ['pnpm', '--filter', '@aij/web', 'exec', 'tsc', '--noEmit'], ['apps/web/tsconfig.json'], 'Applicable full Web types for the real reused Admin host'),
    check('original-owner-and-registration-lint', ['pnpm', 'exec', 'eslint',
      'apps/api/src/plugins/aij-ai/knowledge-csv-parser.ts', 'apps/api/src/plugins/aij-ai/knowledge-csv-rows.test.ts',
      'apps/api/src/plugins/aij-ai/knowledge-application/owner.ts', 'apps/api/src/plugins/aij-ai/knowledge-application/owner.test.ts',
      'apps/api/src/plugins/ai-itrade/enterprise-knowledge-owner.bridge.ts', 'apps/api/src/plugins/ai-itrade/ai-itrade-runtime.module.ts',
      'apps/web/app/admin/plugins/ai-itrade/enterprise-ledger', 'scripts/ai-itrade/b15-resources.mjs', 'scripts/verification/itrade/b15-registration.mjs', '--max-warnings=0'],
    ['scripts/verification/itrade/b15-registration.mjs'], 'Scoped lint of original owner additions; root will extend for subsequent integrated bridges'),
  ] },
};
