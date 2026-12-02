const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const check = (id, command, verification) => ({ id, kind: 'check', command, files: [], verification: [verification], effects });
const api = 'apps/api/src/plugins/ai-itrade/lakehouse-governance/';
const web = 'apps/web/app/ai-itrade/_components/lakehouse-cockpit/';
const prerequisites = [{ id: 'original-isolated-node24', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'], files: [], verification: ['Original pinned runtime and independent installation'], effects }];
export const b24Registration = {
  'IT-016-A': { title: 'IT-B24-A 湖仓治理演练持久化与规则闭环', prerequisites, steps: [
    check('bounded-domain-and-actual-producer', [process.execPath, '--test', api + 'run-domain-tests.mjs'], 'Actual three production rule implementations, strict DTO, canonical raw evidence, CAS/idempotency and serialization'),
    check('nest-original-gate-adapter', ['env', 'TS_NODE_PROJECT=apps/api/tsconfig.json', process.execPath, '--test', '-r', 'ts-node/register', api + 'lakehouse-governance.test.ts'], 'Actual Nest adapter delegates original BusinessAccess and rejects mismatched scopes'),
    check('scoped-api-types', ['pnpm', 'exec', 'tsc', '-p', api + 'tsconfig.json', '--noEmit'], 'Actual API types'),
  ] },
  'IT-016-B': { title: 'IT-B24-B 原型湖仓驾驶舱图谱与交互动效', prerequisites, steps: [
    check('actual-controller-contract-motion', [process.execPath, '--import', './' + web + 'native-loader.mjs', '--test', web + 'cockpit.test.mjs'], 'Actual server producer consumed, 15/18 graph, strict confirmation, CAS, lifecycle and timed motion'),
    check('real-react-rendering', [process.execPath, '--test', web + 'ssr.test.mjs'], 'Actual React renders current producer counts and honest unloaded states'),
    check('scoped-ui-types', ['pnpm', 'exec', 'tsc', '-p', web + 'tsconfig.json', '--noEmit'], 'Actual component and original owner prop types'),
  ] },
  'IT-049-C': { title: 'IT-B24-M 原型湖仓持久治理与驾驶舱集成验收', prerequisites, steps: [
    check('full-api-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], 'Complete production and test API types'),
    check('full-web-types', ['pnpm', '--filter', '@aij/web', 'typecheck'], 'Complete composed Web types'),
    check('original-shell-and-fence', [process.execPath, '--test', 'apps/web/app/ai-itrade/_components/shell/shell.test.cjs', 'apps/web/app/ai-itrade/_host/side-effect-fence.test.mjs'], 'Original shell and same download lifecycle protections'),
    check('batch-lint', [process.execPath, 'scripts/verification/itrade/b24-checks.mjs', 'lint'], 'Exact B24 source and tools'),
    check('real-environment-evidence', [process.execPath, 'scripts/verification/itrade/b24-checks.mjs', 'evidence'], 'Real guarded SQL/HTTP, native pages and compiled artifacts; no model requests'),
  ] },
};
