const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const check = (id, command, files, description) => ({ id, kind: 'check', command, files, verification: [description], effects });
const prerequisites = [check('node-and-pinned-package-manager', [process.execPath, 'scripts/verification/itrade/baseline-check.mjs', 'environment'],
  ['package.json', 'pnpm-lock.yaml'], 'Node24 and repository pinned pnpm; no shared dependency directory')];
const c = 'apps/api/src/plugins/ai-itrade/business-search', web = 'apps/web/app/ai-itrade/_components/business-search';
export const b18Registration = {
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
