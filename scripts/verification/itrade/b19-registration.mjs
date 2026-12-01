const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const step = (id, command, files, detail) => ({ id, kind: 'check', command, files, verification: [detail], effects });
const prerequisites = [step('pinned-independent-runtime', [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'],
  ['package.json', 'pnpm-lock.yaml'], 'Node24, pinned pnpm and independent business installation')];
const targeted = mode => [process.execPath, 'scripts/verification/itrade/b19-checks.mjs', mode];
export const b19Registration = {
  'IT-004-W': { title: 'IT-B19-M 挂载恢复导入修正集成验收', prerequisites, steps: [
    step('actual-front-producer-state-regression', [process.execPath, '--test', 'apps/web/app/ai-itrade/_components/catalog-corrections/catalog-corrections.test.mjs'],
      ['apps/web/app/ai-itrade/_components/catalog-corrections/panel.tsx'], 'Necessary loading markup repair preserves producer contract, state, confirmation and identity fences'),
    step('web-full-types-after-visual-fix', ['pnpm', '--filter', '@aij/web', 'typecheck'], ['apps/web/tsconfig.json'], 'Full applicable frontend types after replacing invalid paragraph container'),
    step('exact-fix-lint', targeted('lint'), ['scripts/verification/itrade/b19-checks.mjs'], 'Final tracked product/tool diff; unchanged backend and HTTP evidence reused'),
  ] },
  'IT-012-B': { title: 'IT-B19-D 导入异常修正与受控重试', prerequisites, steps: [
    step('actual-correction-owner-and-client-contract', targeted('candidate'), ['apps/api/src/plugins/ai-itrade/catalog-corrections/index.ts',
      'apps/web/app/ai-itrade/_components/catalog-corrections/index.ts'], 'Current original owner scope, exact source, immutable attempts and actual producer/decoder contract'),
  ] },
  'IT-004-U': { title: 'IT-B19-Q 导入修正契约与拒绝路径验收工具', prerequisites, steps: [
    step('targeted-tools-and-contracts', targeted('tools'), ['scripts/verification/itrade/b19-checks.mjs'], 'Root-only guarded tools, actual DTO contracts, no credential/model/DB activity during check'),
  ] },
  'IT-004-V': { title: 'IT-B19-M 挂载恢复导入修正集成验收', prerequisites, steps: [
    step('original-catalog-regression', ['pnpm', '--filter', '@aij/api', 'exec', 'node', '--test', '-r', 'ts-node/register',
      'src/plugins/ai-itrade/industry-catalog/industry-catalog.test.ts'], ['apps/api/src/plugins/ai-itrade/industry-catalog/industry-catalog.test.ts'], 'Original import, CSV, counts, exact versions and authorization remain'),
    step('original-catalog-client-regression', [process.execPath, '--test', 'apps/web/app/ai-itrade/_components/industry-catalog/industry-catalog.test.mjs'],
      ['apps/web/app/ai-itrade/_components/industry-catalog/industry-catalog.test.mjs'], 'Original page contract and identity lifetime remain'),
    step('api-full-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], ['apps/api/tsconfig.json'], 'Applicable complete API source and test type check'),
    step('web-full-types', ['pnpm', '--filter', '@aij/web', 'typecheck'], ['apps/web/tsconfig.json'], 'Applicable complete Web types including original host and correction composition'),
    step('real-http-native-zero-model', targeted('evidence'), ['scripts/ai-itrade/b19-model-accounting.mjs'], 'Actual guarded success/denial, refresh/relogin and original budget retention'),
    step('exact-batch-lint', targeted('lint'), ['scripts/verification/itrade/b19-checks.mjs', 'scripts/verification/itrade/b19-registration.mjs'], 'All and only B19 changed code and tools; no unrelated build'),
  ] },
};
