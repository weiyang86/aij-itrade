const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const check = (id, command, verification) => ({ id, kind: 'check', command, files: [], verification: [verification], effects });
const web = 'apps/web/app/ai-itrade/_components/analysis-question-workspace/';
const prerequisites = [{ id: 'original-isolated-node24', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'], files: [], verification: ['Original pinned runtime and independent installation'], effects }];
export const b25Registration = {
  'IT-022-M': { title: 'IT-B25-B 原型AI经营问数与答案展示', prerequisites, steps: [
    check('original-controller-and-real-react', [process.execPath, '--test', web + 'workspace.test.mjs', web + 'ssr.test.mjs'], 'Original owner, actual producer envelope, exact export receipt, identity and React rendering'),
    check('scoped-ui-types', ['pnpm', 'exec', 'tsc', '-p', web + 'tsconfig.json', '--noEmit'], 'Actual component and original owner props'),
    check('scoped-lint', ['pnpm', 'exec', 'eslint', web, '--max-warnings=0'], 'Exact question workspace implementation and tests'),
  ] },
};
