const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const db = { writes: ['.artifacts/itrade-test/'], services: ['owned ai_itrade_test 127.0.0.1:55440'], testDatabase: true, uniqueWriter: true };
const step = (id, command, files, verification, impact = effects) => ({ id, kind: 'check', command, files, verification: [verification], effects: impact });
const environment = [{ id: 'node-and-pinned-package-manager', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'],
  files: ['package.json', 'pnpm-lock.yaml'], verification: ['Node24/locked pnpm/independent dependencies'], effects }];
const tests = (id, files) => step(id, ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register', ...files],
  files.map(file => 'apps/api/' + file), 'Target owner/service tests; substitutes are not HTTP or model proof');
export const b14Registration = {
  'IT-004-O': { title: 'IT-B14-D 共享问答PDF与贸易协作契约验收工具', prerequisites: environment, steps: [
    step('actual-three-module-contracts', [process.execPath, 'scripts/ai-itrade/b14-tools/contracts.mjs', '--pdf-binding', 'scripts/ai-itrade/b14-tools/pdf-binding.mjs'],
      ['scripts/ai-itrade/b14-tools/contracts.mjs', 'scripts/ai-itrade/b14-tools/pdf-binding.mjs'], 'Actual service/DTO/filter/SDK/client targets; explicit port-only, no HTTP/model claims'),
    step('contract-tools-self-tests', [process.execPath, '--test', 'scripts/ai-itrade/b14-tools/tools.test.mjs'], ['scripts/ai-itrade/b14-tools/tools.test.mjs'], 'No implicit network/config/mutation; incomplete binding rejects'),
    step('contract-tools-lint', ['pnpm', 'exec', 'eslint', 'scripts/ai-itrade/b14-tools', '--max-warnings=0'], ['scripts/ai-itrade/b14-tools/pdf-binding.mjs'], 'Scoped contract tooling lint'),
  ] },
  'IT-008-J': { title: 'IT-B14-B 文字PDF资料导入与页码来源闭环', prerequisites: environment, steps: [
    tests('real-parser-controller-and-rejections', ['src/plugins/ai-itrade/pdf-knowledge/pdf-parser.test.ts', 'src/plugins/ai-itrade/pdf-knowledge/pdf-knowledge.test.ts']),
    step('pdf-client-contract-and-identity-targets', [process.execPath, '--test', 'apps/web/app/ai-itrade/_components/pdf-knowledge/pdf-knowledge.test.mjs'],
      ['apps/web/app/ai-itrade/_components/pdf-knowledge/pdf-knowledge.test.mjs'], 'Actual DTO serialization -> client adapter/state; UTF16, errors and identity fences'),
    step('pdf-scoped-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/plugins/ai-itrade/pdf-knowledge',
      'apps/web/app/ai-itrade/_components/pdf-knowledge', '--max-warnings=0'], ['apps/api/src/plugins/ai-itrade/pdf-knowledge/pdf-parser.ts'], 'Parser/service/UI scoped lint'),
  ] },
  'IT-004-N': { title: 'IT-B14-M 共享装配与串行集成验收', prerequisites: environment, steps: [
    step('current-shared-host-web-types', ['pnpm', '--filter', '@aij/web', 'typecheck'], ['apps/web/app/ai-itrade/_host/business-workspace-host.tsx'], 'Current candidate full Web types; PDF/final environment separate'),
    step('current-shared-host-api-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], ['apps/api/src/plugins/ai-itrade/enterprise-service.ts'], 'Current candidate full API/test types'),
    step('current-module-http-native-evidence-readback', [process.execPath, 'scripts/verification/itrade/b14-module-evidence.mjs'], ['scripts/verification/itrade/b14-module-evidence.mjs'], 'Three actual modules, lifecycle refusals, native success/failure and original paid Run; final clean service/screenshots separate'),
    step('current-host-and-tool-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/plugins/ai-itrade/enterprise-service.ts',
      'apps/web/app/ai-itrade/_host/business-workspace-host.tsx', 'apps/web/app/ai-itrade/_host/collaboration-record-picker.tsx',
      'apps/web/app/ai-itrade/_host/marketing-collaboration-host.tsx', 'apps/web/app/ai-itrade/_host/trade-collaboration-host.tsx',
      'apps/web/app/ai-itrade/shared-knowledge-questions/page.tsx', 'apps/web/app/ai-itrade/trade-collaboration/page.tsx',
      'scripts/ai-itrade/b14-resources.mjs', 'scripts/ai-itrade/b14-rollout.mjs', 'scripts/ai-itrade/b14-security-http.mjs',
      'scripts/ai-itrade/b14-shared-questions-http.mjs', 'scripts/ai-itrade/b14-trade-collaboration-http.mjs',
      'scripts/ai-itrade/b14-pdf-http.mjs', 'scripts/ai-itrade/b14-pdf-security-http.mjs', 'scripts/ai-itrade/b14-pdf-question-http.mjs',
      'scripts/ai-itrade/b14-pdf-pagination-http.mjs', 'apps/api/src/plugins/ai-itrade/pdf-knowledge-owner.bridge.ts', 'apps/api/test/b14-pdf-pagination.test.ts',
      'apps/web/app/ai-itrade/pdf-knowledge/page.tsx', 'scripts/verification/itrade/b14-module-evidence.mjs',
      'scripts/verification/itrade/b14-ac-evidence.mjs', 'scripts/verification/itrade/b14-registration.mjs', '--max-warnings=0'],
      ['scripts/verification/itrade/b14-registration.mjs'], 'Original host and original APIs/controlled private configuration tools lint'),
  ] },
  'IT-008-H': { title: 'IT-B14-M1 原owner门禁文件与模型公共装配', prerequisites: [...environment,
    step('test-database-target', [process.execPath, 'scripts/ai-itrade/test-database.mjs', 'check'], ['scripts/ai-itrade/test-database.mjs'], 'Actual database/user/container/volume check', db)], steps: [
    tests('published-source-original-owner-and-gate', ['src/plugins/aij-ai/knowledge-application/owner.test.ts',
      'src/plugins/ai-itrade/enterprise-knowledge-runtime/runtime.test.ts', 'src/plugins/ai-itrade/business-access/business-access.test.ts',
      'src/plugins/ai-itrade/marketing-collaboration/collaboration.test.ts', 'src/plugins/ai-itrade/trade-collaboration/collaboration.test.ts', 'test/b14-owner-boundaries.test.ts']),
    tests('pdf-one-snapshot-pagination', ['test/b14-pdf-pagination.test.ts']),
    step('sdk-bounded-error-header-contract', [process.execPath, '--test', 'packages/sdk/test/contracts-sdk.test.mjs'], ['packages/sdk/src/index.ts', 'packages/sdk/test/contracts-sdk.test.mjs'], 'Original SDK safe status and bounded machine code, no error body leakage'),
    step('complete-api-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], ['apps/api/src/plugins/ai-itrade/shared-knowledge-questions-owner.bridge.ts'], 'Full API and test types'),
    step('real-synthetic-pdf-parser-probe', [process.execPath, 'scripts/ai-itrade/b14-pdf-parser-probe.mjs'], ['scripts/ai-itrade/b14-pdf-parser-probe.mjs', 'apps/api/package.json'], 'Actual PDFKit bytes -> PDF.js two pages -> text -> cleanup; no model'),
    step('original-model-budget-read-plan', [process.execPath, 'scripts/ai-itrade/b14-model-configuration.mjs', 'plan'], ['scripts/ai-itrade/b14-model-configuration.mjs'], 'Original cumulative/unknown reservation preserved, B14 max8/cap44/cost1yuan unchanged; read only', db),
    step('shared-scoped-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/files/client-files.service.ts', 'apps/api/src/plugins/ai-itrade/business-files.ts',
      'apps/api/src/plugins/ai-itrade/enterprise-knowledge-owner.bridge.ts', 'apps/api/src/plugins/ai-itrade/shared-knowledge-questions-owner.bridge.ts',
      'apps/api/src/plugins/aij-ai/knowledge-application', 'apps/api/src/plugins/ai-itrade/business-access', 'apps/api/src/plugins/ai-itrade/marketing-collaboration',
      'apps/api/src/plugins/ai-itrade/trade-collaboration', 'apps/api/src/plugins/ai-itrade/ai-itrade-runtime.module.ts', 'apps/api/test/b14-owner-boundaries.test.ts',
      'scripts/ai-itrade/b14-model-configuration.mjs', 'scripts/ai-itrade/b14-pdf-parser-probe.mjs', 'scripts/verification/itrade/b14-registration.mjs', '--max-warnings=0'],
      ['scripts/verification/itrade/b14-registration.mjs'], 'Original owner/Gate/file bridge/budget/registration lint'),
  ] },
  'IT-008-I': { title: 'IT-B14-A 企业共享知识来源问答闭环', prerequisites: environment, steps: [
    tests('shared-questions-port-and-contract-targets', ['src/plugins/ai-itrade/shared-knowledge-questions/shared-knowledge-questions.test.ts']),
    step('shared-questions-ui-and-real-server-contract', [process.execPath, '--test', 'apps/web/app/ai-itrade/_components/shared-knowledge-questions/shared-knowledge-questions.test.mjs'],
      ['apps/web/app/ai-itrade/_components/shared-knowledge-questions/shared-knowledge-questions.test.mjs'], 'Actual service serialization consumed by frontend adapter, state/identity/old-download targets; not native HTTP'),
    step('shared-questions-scoped-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/plugins/ai-itrade/shared-knowledge-questions',
      'apps/web/app/ai-itrade/_components/shared-knowledge-questions', '--max-warnings=0'], ['apps/api/src/plugins/ai-itrade/shared-knowledge-questions/owner.port.ts'], 'Scoped API/UI lint'),
  ] },
  'IT-007-C': { title: 'IT-B14-C 贸易文档协作分派与撤销闭环', prerequisites: environment, steps: [
    tests('trade-collaboration-targets', ['src/plugins/ai-itrade/trade-collaboration/collaboration.test.ts']),
    step('trade-collaboration-ui-targets', [process.execPath, '--test', 'apps/web/app/ai-itrade/_components/trade-collaboration/collaboration.test.mjs'],
      ['apps/web/app/ai-itrade/_components/trade-collaboration/collaboration.test.mjs'], 'Original state/fence and explicit confirmation, errors/CAS/identity targets; not native HTTP'),
    step('trade-collaboration-scoped-lint', ['pnpm', 'exec', 'eslint', 'apps/api/src/plugins/ai-itrade/trade-collaboration', 'apps/web/app/ai-itrade/_components/trade-collaboration', '--max-warnings=0'],
      ['apps/api/src/plugins/ai-itrade/trade-collaboration/collaboration.service.ts'], 'Scoped API/UI lint'),
  ] },
};
