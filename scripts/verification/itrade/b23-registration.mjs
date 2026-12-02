const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const check = (id, command, verification) => ({ id, kind: 'check', command, files: [], verification: [verification], effects });
const web = 'apps/web/app/ai-itrade/_components/';
const node = (id, files) => check(id, [process.execPath, '--test', ...files.map(file => web + file)], 'Actual original controllers, producer contracts and React rendering; isolated tests do not replace real HTTP');
const prerequisites = [{ id: 'node24-and-original-locked-runtime', command: [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'], files: [], verification: ['Independent project runtime; Foundation read only'], effects }];
export const b23Registration = {
  'IT-022-K': { title: 'IT-B23-A 经营工作台与AI分析决策门户', prerequisites, steps: [
    node('overview-and-analysis-original-owner-contract', ['operating-workspace/operating-workspace.test.mjs', 'operating-workspace/ssr.test.mjs', 'analysis-decision/analysis-decision.test.mjs']),
    check('operating-local-strict-types', ['pnpm', 'exec', 'tsc', '-p', web + 'operating-workspace/tsconfig.json'], 'Scoped strict implementation and actual owner contracts'),
  ] },
  'IT-014-F': { title: 'IT-B23-B RAG知识检索与数据湖仓门户', prerequisites, steps: [
    check('actual-producer-and-retained-owner-views', [process.execPath, 'scripts/verification/itrade/b23-checks.mjs', 'knowledge'], 'Actual server-produced samples, original API validation, exact lineage and correction selector'),
    check('knowledge-local-strict-types', ['pnpm', 'exec', 'tsc', '-p', web + 'knowledge-portal/tsconfig.json'], 'Scoped strict actual knowledge owner props'),
  ] },
  'IT-028-A': { title: 'IT-B23-C 跨境沟通线索收件箱与跟进闭环', prerequisites, steps: [
    node('original-lead-cas-and-three-pane-rendering', ['cross-border-communication/communication.test.mjs', 'cross-border-communication/ssr.test.mjs']),
    check('communication-local-strict-types', ['pnpm', 'exec', 'tsc', '-p', web + 'cross-border-communication/tsconfig.json'], 'Original LeadApi and immutable follow-up history'),
  ] },
  'IT-049-B': { title: 'IT-B23-M 客户门户五板块装配与真实验收', prerequisites, steps: [
    check('server-admitted-navigation-and-same-enterprise-links', [process.execPath, '--test', 'scripts/ai-itrade/b23-portal-navigation.test.cjs', web + 'shell/shell.test.cjs'], 'Original permissions only; no new grant or bypass'),
    check('complete-api-types', ['pnpm', '--filter', '@aij/api', 'typecheck'], 'Full API types'),
    check('complete-web-types', ['pnpm', '--filter', '@aij/web', 'typecheck'], 'Full composed Web types'),
    check('batch-exact-lint', [process.execPath, 'scripts/verification/itrade/b23-checks.mjs', 'lint'], 'Only B23 actual source and tools lint'),
    check('actual-native-http-build-and-budget', [process.execPath, 'scripts/verification/itrade/b23-checks.mjs', 'evidence'], 'Original protected local test environment; actual saved records, native pages, build and model accounting'),
  ] },
};
