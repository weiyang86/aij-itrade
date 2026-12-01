const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const check = (id, command, files, description) => ({ id, kind: 'check', command, files, verification: [description], effects });
const prerequisites = [check('node-and-pinned-package-manager', [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'],
  ['package.json', 'pnpm-lock.yaml'], 'Node24 and repository pinned pnpm; no shared dependency directory')];
const c = 'apps/api/src/plugins/ai-itrade/business-search', web = 'apps/web/app/ai-itrade/_components/business-search';
const d = 'apps/api/src/plugins/ai-itrade/trade-pdf-evidence', dw = 'apps/web/app/ai-itrade/_components/trade-pdf-evidence';
const a = 'apps/api/src/plugins/ai-itrade/enterprise-business-audit', b = 'apps/web/app/components/ai-itrade/enterprise-business-audit';
export const b18Registration = {
  'IT-022-J': { title: 'IT-B18-M1 企业搜索审计证据包公共装配', prerequisites, steps: [
    check('actual-original-source-detail-dto', [process.execPath, '--test', 'scripts/ai-itrade/b18-host-contract.test.mjs'],
      ['scripts/ai-itrade/b18-host-contract.test.mjs'], 'All four source navigation requests are accepted by actual original API detail DTOs'),
    check('original-owners-revocation-rollback-and-filter', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register',
      'src/plugins/ai-itrade/business-access/business-access.test.ts', 'src/plugins/ai-itrade/admin-access/admin-business-access.test.ts',
      'src/plugins/ai-itrade/trade-documents/trade-documents.test.ts', 'src/plugins/ai-itrade/trade-reports/trade-reports.test.ts',
      'src/plugins/ai-itrade/marketing-tasks/marketing-tasks.test.ts', 'src/plugins/ai-itrade/b18-owner-bridges.test.ts'],
      ['apps/api/src/plugins/ai-itrade/b18-owner-bridges.test.ts'], 'Original scoped predicates, single transaction report/file composition, audit permission recheck and failure rollback'),
    check('full-api-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], ['apps/api/tsconfig.json'], 'Full API source and test types'),
    check('full-web-types', ['pnpm', '--filter', '@aij/web', 'typecheck'], ['apps/web/tsconfig.json'], 'Full Web types with original hosts and precise ledger links'),
    check('original-config-only-host', ['pnpm', '--filter', '@aij/api', 'test'], ['apps/api/test/assembly.test.ts'], 'Actual original config-only host boots with lazy bridges'),
    check('real-http-and-original-budget-evidence', [process.execPath, 'scripts/verification/itrade/b18-module-evidence.mjs'],
      ['scripts/verification/itrade/b18-module-evidence.mjs'], 'Root-only guarded real HTTP matrices, no new model run or cost; native/final seal separate'),
    check('exact-root-lint', [process.execPath, 'scripts/verification/itrade/b18-root-lint.mjs'], ['scripts/verification/itrade/b18-root-lint.mjs'], 'All B18 changed source and tools only, no unrelated build'),
  ] },
  'IT-004-T': { title: 'IT-B18-M 企业搜索审计证据包集成验收', prerequisites, steps: [
    check('actual-three-producers-and-client-lifetimes', [process.execPath, '--test',
      web + '/business-search.test.mjs', dw + '/contract.test.mjs', b + '/contract.test.mjs',
      'apps/web/app/admin/plugins/ai-itrade/_components/business-ledger/business-ledger.test.mjs',
      'apps/web/app/admin/plugins/ai-itrade/_components/admin-campaign-leads/admin-campaign-leads.test.mjs',
      'apps/web/app/ai-itrade/_components/trade-workbench/trade-workbench.test.mjs'], [b + '/contract.test.mjs'],
      'Actual serializer envelopes, original SDK, effect replay, source selection, original report/ledger contracts and old-response/download fences'),
    check('real-http-native-and-zero-model', [process.execPath, 'scripts/verification/itrade/b18-module-evidence.mjs', '--native'],
      ['scripts/verification/itrade/b18-module-evidence.mjs'], 'Actual native operation, refresh/relogin/keyboard/source plus successful and denied real HTTP; final same-HEAD screenshots separately mandatory'),
    check('exact-root-lint', [process.execPath, 'scripts/verification/itrade/b18-root-lint.mjs'], ['scripts/verification/itrade/b18-root-lint.mjs'], 'Final exact B18 source/tool lint'),
  ] },
  'IT-044-B': { title: 'IT-B18-A 企业业务审计授权查询', prerequisites, steps: [
    check('static-global-permissions-safe-query-producer', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register', 'src/plugins/ai-itrade/enterprise-business-audit/enterprise-business-audit.test.ts'],
      [a + '/enterprise-business-audit.test.ts'], 'Four static kinds, original GLOBAL guard conjunction, exact object/CID association and original null-Workspace platform boundary'),
    check('scoped-strict', ['pnpm', 'exec', 'tsc', '-p', a + '/tsconfig.json'], [a + '/tsconfig.json'], 'Scoped audit API strict types'),
    check('exact-scope-lint', ['pnpm', 'exec', 'eslint', a, '--max-warnings=0'], [a + '/index.ts'], 'Independent audit implementation, no duplicate AuditLog owner'),
  ] },
  'IT-044-C': { title: 'IT-B18-B 企业业务审计查询页面', prerequisites, steps: [
    check('actual-original-producer-consumer-contract', [process.execPath, '--test', b + '/contract.test.mjs'],
      [b + '/contract.test.mjs'], 'Actual A serializer producer through original SDK, paging/errors/identity and safe original source selectors'),
    check('scoped-strict', ['pnpm', 'exec', 'tsc', '-p', b + '/tsconfig.json', '--noEmit'], [b + '/tsconfig.json'], 'Scoped audit UI strict types'),
    check('exact-scope-lint', ['pnpm', 'exec', 'eslint', b, '--max-warnings=0'], [b + '/index.ts'], 'Original Foundation UI reuse plus independent business filter/projection differences'),
  ] },
  'IT-024-F': { title: 'IT-B18-D 贸易PDF证据包导出', prerequisites, steps: [
    check('actual-evidence-and-error-producer', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register', 'src/plugins/ai-itrade/trade-pdf-evidence/trade-pdf-evidence.test.ts'],
      [d + '/trade-pdf-evidence.test.ts'], 'Exact persisted version chain, canonical digest, original report bytes and integrated original 422 filter'),
    check('original-sdk-binary-and-late-download-fence', [process.execPath, '--test', dw + '/contract.test.mjs'],
      [dw + '/contract.test.mjs'], 'Actual producer sample consumed by original SDK/binary contract, old Blob and identity denial fences'),
    check('api-scoped-strict', ['pnpm', 'exec', 'tsc', '-p', d + '/tsconfig.scoped.json'], [d + '/tsconfig.scoped.json'], 'Scoped API strict types'),
    check('web-scoped-strict', ['pnpm', 'exec', 'tsc', '-p', dw + '/tsconfig.json', '--noEmit'], [dw + '/tsconfig.json'], 'Scoped UI strict types'),
    check('exact-scope-lint', ['pnpm', 'exec', 'eslint', d, dw, 'scripts/verification/itrade/b18-registration.mjs', '--max-warnings=0'],
      [d + '/index.ts', dw + '/index.ts'], 'Independent evidence implementation, no original report storage/schema change'),
  ] },
  'IT-037-B': { title: 'IT-B18-C 当前企业业务记录搜索', prerequisites, steps: [
    check('original-gate-query-producer-contract', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register', 'src/plugins/ai-itrade/business-search/business-search.test.ts'],
      [c + '/business-search.test.ts'], 'Original access.run, mandatory owner predicate, literal bounded title query and actual wire serializer'),
    check('actual-producer-to-original-sdk-and-ui-fence', [process.execPath, '--test', web + '/business-search.test.mjs'],
      [web + '/business-search.test.mjs'], 'Actual producer sample consumed through original SDK; exact paging, Unicode, late identity and navigation receipt'),
    check('api-scoped-strict', ['pnpm', 'exec', 'tsc', '-p', c + '/tsconfig.json', '--noEmit'], [c + '/tsconfig.json'], 'Scoped API strict types'),
    check('web-scoped-strict', ['pnpm', 'exec', 'tsc', '-p', web + '/tsconfig.json', '--noEmit'], [web + '/tsconfig.json'], 'Scoped client strict types'),
    check('exact-scope-lint', ['pnpm', 'exec', 'eslint', c, web, 'scripts/verification/itrade/b18-registration.mjs', '--max-warnings=0'],
      [c + '/index.ts', web + '/index.ts'], 'Only this independent implementation and verification entry; root real integration remains separate'),
  ] },
};
