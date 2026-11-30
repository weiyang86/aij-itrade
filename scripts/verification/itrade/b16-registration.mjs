const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const check = (id, command, files, verification) => ({ id, kind: 'check', command, files, verification: [verification], effects });
const prerequisites = [check('node-and-pinned-package-manager', [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'], ['package.json', 'pnpm-lock.yaml'], 'Node24 and repository-pinned pnpm; isolated project dependencies')];
const a = 'apps/api/src/plugins/ai-itrade/admin-access-review';
const c = 'apps/web/app/ai-itrade/_components/business-review-center';
const b = 'apps/web/app/admin/plugins/ai-itrade/_components/admin-access-review';
const d = 'scripts/ai-itrade/b16-acceptance';
export const b16Registration = {
  'IT-004-R': { title: 'IT-B16-M Admin访问复核与客户端审核中心集成验收', prerequisites, steps: [
    check('real-owner-http-native-and-original-full-type-evidence', [process.execPath, 'scripts/verification/itrade/b16-module-evidence.mjs'],
      ['scripts/verification/itrade/b16-module-evidence.mjs'], 'Compose selected real core, owner drift/clock/concurrency/atomicity, original authority, native relogin and regression matrices; preserve initial failures; reuse unchanged full-type gates'),
    check('final-root-evidence-tool-lint', ['pnpm','exec','eslint','scripts/ai-itrade/b16-regression-http.mjs','scripts/ai-itrade/b16-model-accounting.mjs',
      'scripts/ai-itrade/b16-final-check.mjs','scripts/verification/itrade/b16-module-evidence.mjs','scripts/verification/itrade/b16-registration.mjs','--max-warnings=0'],
      ['scripts/verification/itrade/b16-registration.mjs'], 'Exact final tools and registration lint; clean runtime and same-HEAD PNG seal performed after commit'),
  ] },
  'IT-008-O': { title: 'IT-B16-E 宿主实测缺陷修复', prerequisites, steps: [
    check('original-denial-audit-and-clock-regression', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register', 'src/plugins/ai-itrade/b16-grant-bridge.test.ts'],
      ['apps/api/src/plugins/ai-itrade/b16-grant-bridge.test.ts'], 'Original direct expansion403 now has separately authorized failed audit; original CAS revoke, internal capability, atomicity and final clock remain'),
    check('scoped-contract-and-fault-safety', [process.execPath, '--test', 'scripts/ai-itrade/b16-acceptance/safety.test.mjs', 'scripts/ai-itrade/b11-publication-acceptance/safety.test.mjs'],
      ['scripts/ai-itrade/b11-publication-acceptance/temporary.mjs'], 'New original grant audit fault module is from a strict enum; target guard and root loader safety retained'),
    check('api-types-after-original-policy-fix', ['pnpm', '--filter', '@aij/api', 'typecheck'], ['apps/api/tsconfig.json'], 'Applicable full source/test API types after narrow original-owner policy change'),
    check('exact-fix-and-verification-tool-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/client-workspaces/admin-workspace-grants.policy.ts',
      'apps/api/src/client-workspaces/admin-workspace-grants.service.ts', 'apps/api/src/plugins/ai-itrade/admin-access-review-owner.bridge.ts',
      'apps/api/src/plugins/ai-itrade/b16-grant-bridge.test.ts', 'scripts/ai-itrade/b16-root-http.mjs', 'scripts/ai-itrade/b16-owner-http.mjs',
      'scripts/ai-itrade/b16-authority-http.mjs', 'scripts/ai-itrade/b11-publication-acceptance/temporary.mjs', 'scripts/verification/itrade/b16-registration.mjs', '--max-warnings=0'],
    ['scripts/verification/itrade/b16-registration.mjs'], 'Exact E original owner and guarded actual-HTTP/fault tools lint; CSS inspected in real desktop/narrow host'),
  ] },
  'IT-008-M': { title: 'IT-B16-B Admin企业访问授权复核页面', prerequisites, steps: [
    check('actual-producer-and-original-admin-ui-state', [process.execPath, '--test', b + '/admin-access-review.test.mjs'], [b + '/admin-access-review.test.mjs'], 'Pinned original A serializer wire samples, explicit SysUser capability, page/modal/identity/expiry/conflict and focus contracts'),
    check('admin-ui-scoped-strict', ['pnpm', 'exec', 'tsc', '-p', b + '/tsconfig.json'], [b + '/tsconfig.json'], 'Candidate strict types'),
    check('admin-ui-scoped-lint', ['pnpm', 'exec', 'eslint', b, '--max-warnings=0'], [b + '/index.ts'], 'Exact candidate scope lint'),
  ] },
  'IT-004-Q': { title: 'IT-B16-D 访问复核与业务审核中心契约验收工具', prerequisites, steps: [
    check('real-producers-sdk-and-consumers', [process.execPath, d + '/contract.mjs'], [d + '/contract.mjs'], 'Actual production serializers → JSON → original SDK → delivered consumer; simulated transport explicitly identified'),
    check('execution-and-private-adapter-safety', [process.execPath, '--test', d + '/safety.test.mjs'], [d + '/safety.test.mjs'], 'Default plan/import pure, invalid ownership before private loading, separate reviewer identities and safe bounded original CAS cleanup'),
    check('acceptance-tool-scoped-lint', ['pnpm', 'exec', 'eslint', d, '--max-warnings=0'], [d + '/main.mjs'], 'Exact tooling scope lint; target tools do not claim native or DB acceptance'),
  ] },
  'IT-008-N': { title: 'IT-B16-M1 原grant与审核门禁公共装配', prerequisites, steps: [
    check('original-grant-and-final-clock-fences', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register',
      'src/plugins/ai-itrade/b16-grant-bridge.test.ts', 'src/plugins/ai-itrade/admin-access-review/admin-access-review.test.ts',
      'src/plugins/ai-itrade/admin-ledger/plugin-routes.test.ts'], ['apps/api/src/plugins/ai-itrade/b16-grant-bridge.test.ts'], 'Original owner reuse, direct expansion denial/revoke preservation, internal transaction capability, original namespace, final participant clock and atomic rollback; no fake SQL proof'),
    check('five-locale-navigation-regression', [process.execPath, '--test', 'apps/web/app/ai-itrade/_components/personal-preferences/preferences.test.mjs'], ['apps/web/app/ai-itrade/_components/personal-preferences/dictionary.ts'], 'Server-authorized new review navigation has all five existing portal labels, preferences and old identity fences retained'),
    check('full-api-source-and-test-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], ['apps/api/tsconfig.json'], 'Full applicable API source/test types'),
    check('full-mounted-web-types', ['pnpm', '--filter', '@aij/web', 'exec', 'tsc', '--noEmit'], ['apps/web/tsconfig.json'], 'Full mounted original AdminShell and client host types'),
    check('config-only-original-host-assembly', ['pnpm', '--filter', '@aij/api', 'test'], ['apps/api/test/assembly.test.ts'], 'Existing actual config-only host boots; lazy original identity owners fail closed without secrets'),
    check('root-exact-scope-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/auth/auth.service.ts', 'apps/api/src/client-workspaces/admin-workspace-access.service.ts',
      'apps/api/src/client-workspaces/admin-workspace-grants.service.ts', 'apps/api/src/client-workspaces/admin-workspace-grants.helpers.ts',
      'apps/api/src/client-workspaces/admin-workspace-grants.dto.ts', 'apps/api/src/client-workspaces/admin-workspace-grants.policy.ts', 'apps/api/src/client-workspaces/admin-workspace-grants.controller.ts',
      'apps/api/src/plugins/ai-itrade/admin-access-review-owner.bridge.ts', 'apps/api/src/plugins/ai-itrade/admin-access-review.controller.ts', 'apps/api/src/plugins/ai-itrade/b16-grant-bridge.test.ts',
      'apps/api/src/plugins/ai-itrade/enterprise-service.ts', 'apps/api/src/plugins/ai-itrade/ai-itrade-runtime.module.ts',
      'apps/api/src/plugins/ai-itrade/ai-itrade-plugin.ts', 'apps/api/src/plugin-runtime/plugin-manifest.ts', 'apps/api/src/menus/menu-availability.service.ts',
      'apps/api/src/plugins/ai-itrade/admin-ledger/plugin-routes.test.ts', 'apps/web/app/ai-itrade/_host/business-workspace-host.tsx', 'apps/web/app/ai-itrade/reviews',
      'apps/web/app/ai-itrade/_components/personal-preferences/dictionary.ts', 'apps/web/app/admin/plugins/ai-itrade/admin-access-review',
      'scripts/ai-itrade/b16-fixtures.mjs', 'scripts/ai-itrade/b16-root-http.mjs', 'scripts/ai-itrade/b16-live-adapter.mjs', 'scripts/ai-itrade/b16-client-fixtures.mjs',
      'scripts/verification/itrade/b16-registration.mjs', '--max-warnings=0'], ['scripts/verification/itrade/b16-registration.mjs'], 'Exact root original-owner/host/guarded tooling scope lint'),
  ] },
  'IT-008-L': { title: 'IT-B16-A Admin企业访问授权申请与独立复核服务', prerequisites, steps: [
    check('metadata-and-original-owner-port-contract', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register', 'src/plugins/ai-itrade/admin-access-review/admin-access-review.test.ts'], [a + '/admin-access-review.test.ts'], 'Exact original transaction ports, independent review, immutable metadata, CAS, expiry and final source rechecks; target doubles are not HTTP/DB proof'),
    check('api-scoped-strict', ['pnpm', 'exec', 'tsc', '-p', a + '/tsconfig.json'], [a + '/tsconfig.json'], 'Candidate strict types'),
    check('api-scoped-lint', ['pnpm', 'exec', 'eslint', a, '--max-warnings=0'], [a + '/index.ts'], 'Exact candidate lint'),
  ] },
  'IT-030-A': { title: 'IT-B16-C 客户端营销与知识业务审核中心', prerequisites, steps: [
    check('original-producer-to-consumer-and-identity-fences', [process.execPath, '--test', c + '/business-review-center.test.mjs'], [c + '/business-review-center.test.mjs'], 'Actual original CampaignReview/KnowledgeSharing serializers and DTOs, independent pages, exact decisions, conflict/input/late-response protection'),
    check('web-scoped-strict', ['pnpm', 'exec', 'tsc', '-p', c + '/tsconfig.json'], [c + '/tsconfig.json'], 'Candidate strict types'),
    check('web-scoped-lint', ['pnpm', 'exec', 'eslint', c, '--max-warnings=0'], [c + '/index.ts'], 'Exact candidate lint'),
  ] },
};
