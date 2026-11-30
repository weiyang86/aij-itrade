const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const check = (id, command, files, verification) => ({ id, kind: 'check', command, files, verification: [verification], effects });
const prerequisites = [check('node-and-pinned-package-manager', [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'],
  ['package.json', 'pnpm-lock.yaml'], 'Actual Node24, pinned pnpm and independent project dependencies')];

export const b15Registration = {
  'IT-008-K': { title: 'IT-B15-M1 原owner门禁配置与目录公共装配', prerequisites, steps: [
    check('original-knowledge-owner-and-structured-csv', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register',
      'src/plugins/aij-ai/knowledge-csv-rows.test.ts', 'src/plugins/aij-ai/knowledge-application/owner.test.ts'],
    ['apps/api/src/plugins/aij-ai/knowledge-csv-rows.test.ts', 'apps/api/src/plugins/aij-ai/knowledge-application/owner.test.ts'],
    'Original CSV limits/quoted cells and byte-compatible legacy text; private active author/enterprise/version dedup and live original authorization/audit; not SQL/HTTP proof'),
    check('full-api-types', ['pnpm', '--filter', '@aij/api', 'exec', 'tsc', '--noEmit'], ['apps/api/tsconfig.json'], 'Applicable full API types'),
    check('original-owner-and-registration-lint', ['pnpm', 'exec', 'eslint',
      'apps/api/src/plugins/aij-ai/knowledge-csv-parser.ts', 'apps/api/src/plugins/aij-ai/knowledge-csv-rows.test.ts',
      'apps/api/src/plugins/aij-ai/knowledge-application/owner.ts', 'apps/api/src/plugins/aij-ai/knowledge-application/owner.test.ts',
      'apps/api/src/plugins/ai-itrade/enterprise-knowledge-owner.bridge.ts', 'scripts/verification/itrade/b15-registration.mjs', '--max-warnings=0'],
    ['scripts/verification/itrade/b15-registration.mjs'], 'Scoped lint of original owner additions; root will extend for subsequent integrated bridges'),
  ] },
};
