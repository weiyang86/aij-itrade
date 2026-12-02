const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const check = (id, command, verification) => ({ id, kind: 'check', command, files: [], verification: [verification], effects });
const web = 'apps/web/app/ai-itrade/_components/analysis-question-workspace/';
const prerequisites = [{ id: 'original-isolated-node24', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'], files: [], verification: ['Original pinned runtime and independent installation'], effects }];
export const b25Registration = {
  'IT-049-D': { title: 'IT-B25-M 原型AI分析决策门户装配与真实验收', prerequisites, steps: [
    check('full-web-types', ['pnpm', '--filter', '@aij/web', 'typecheck'], 'Complete composed Web types'),
    check('original-shell-and-fence', [process.execPath, '--test', 'apps/web/app/ai-itrade/_components/shell/shell.test.cjs', 'apps/web/app/ai-itrade/_host/side-effect-fence.test.mjs'], 'Original shell and download lifecycle protections'),
    check('batch-scope', [process.execPath, 'scripts/verification/itrade/b25-checks.mjs', 'scope'], 'Web-only scope and original server producer'),
    check('batch-lint', [process.execPath, 'scripts/verification/itrade/b25-checks.mjs', 'lint'], 'Exact B25 source and tools'),
    check('real-environment-evidence', [process.execPath, 'scripts/verification/itrade/b25-checks.mjs', 'evidence'], 'Real guarded HTTP, native pages and Web compilation; unchanged API and zero new model requests'),
  ] },
  'IT-022-L': { title: 'IT-B25-A 原型分析概览与真实指标图表', prerequisites, steps: [
    check('actual-producer-chart-domain', [process.execPath, '--import', './apps/web/app/ai-itrade/_components/analysis-cockpit/native-loader.mjs', '--test', 'apps/web/app/ai-itrade/_components/analysis-cockpit/charts.test.mjs'], 'Actual server producer, original V2 validation, exact sum, null/zero/identity handling'),
    check('actual-react-cockpit', [process.execPath, '--test', 'apps/web/app/ai-itrade/_components/analysis-cockpit/ssr.test.mjs'], 'Actual React and producer counts, modal details, preserved questions and safe literal text'),
    check('scoped-cockpit-types', ['pnpm', 'exec', 'tsc', '-p', 'apps/web/app/ai-itrade/_components/analysis-cockpit/tsconfig.json', '--noEmit'], 'Actual overview component and original owner props'),
    check('scoped-cockpit-lint', ['pnpm', 'exec', 'eslint', 'apps/web/app/ai-itrade/_components/analysis-cockpit/', '--max-warnings=0'], 'Exact cockpit implementation and tests'),
  ] },
  'IT-022-M': { title: 'IT-B25-B 原型AI经营问数与答案展示', prerequisites, steps: [
    check('original-controller-and-real-react', [process.execPath, '--test', web + 'workspace.test.mjs', web + 'ssr.test.mjs'], 'Original owner, actual producer envelope, exact export receipt, identity and React rendering'),
    check('scoped-ui-types', ['pnpm', 'exec', 'tsc', '-p', web + 'tsconfig.json', '--noEmit'], 'Actual component and original owner props'),
    check('scoped-lint', ['pnpm', 'exec', 'eslint', web, '--max-warnings=0'], 'Exact question workspace implementation and tests'),
  ] },
};
