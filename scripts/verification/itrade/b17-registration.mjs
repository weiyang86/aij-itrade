const effects = { writes: ['.artifacts/'], services: [], testDatabase: false, uniqueWriter: false };
const check = (id,command,files,verification) => ({id,kind:'check',command,files,verification:[verification],effects});
const prerequisites = [check('node-and-pinned-package-manager',[process.execPath,'scripts/verification/itrade/baseline-check.mjs','environment'],['package.json','pnpm-lock.yaml'],'Node24 and locked pnpm; no shared dependency tree')];
const a='apps/api/src/plugins/ai-itrade/trade-pdf-import',c='apps/api/src/plugins/ai-itrade/admin-campaign-leads';
export const b17Registration = {
  'IT-022-G': {title:'IT-B17-M1 原owner与PDF台账公共装配',prerequisites,steps:[
    check('original-owner-and-scope-regression',['pnpm','--filter','@aij/api','exec','node','--test','-r','ts-node/register',
      'src/plugins/ai-itrade/business-access/business-access.test.ts','src/plugins/ai-itrade/admin-access/admin-business-access.test.ts',
      'src/plugins/ai-itrade/trade-documents/trade-documents.test.ts','src/plugins/ai-itrade/campaign-publication/campaign-publication.test.ts',
      'src/plugins/ai-itrade/b17-owner-bridges.test.ts'],['apps/api/src/plugins/ai-itrade/b17-owner-bridges.test.ts'],'Original create tx, read-only PDF collection authority, per-feature Admin grants, unique publication validity and metadata-before-storage limits'),
    check('full-api-types',['pnpm','--filter','@aij/api','typecheck'],['apps/api/tsconfig.json'],'Full API source and test types after original-owner assembly'),
    check('original-config-only-host',['pnpm','--filter','@aij/api','test'],['apps/api/test/assembly.test.ts'],'Actual config-only host still boots; original identities stay lazy and fail closed'),
    check('root-shared-scope-lint',['pnpm','exec','eslint','apps/api/src/plugins/ai-itrade/trade-pdf-owner.bridge.ts',
      'apps/api/src/plugins/ai-itrade/admin-publication-validity.bridge.ts','apps/api/src/plugins/ai-itrade/b17-owner-bridges.test.ts',
      'apps/api/src/plugins/ai-itrade/trade-documents/trade-documents.service.ts','apps/api/src/plugins/ai-itrade/trade-documents/trade-documents.test.ts',
      'apps/api/src/plugins/ai-itrade/campaign-publication/campaign-publication.service.ts','apps/api/src/plugins/ai-itrade/campaign-publication/campaign-publication.test.ts',
      'apps/api/src/plugins/ai-itrade/business-access/business-access.service.ts','apps/api/src/plugins/ai-itrade/business-access/business-access.test.ts',
      'apps/api/src/plugins/ai-itrade/business-files.ts','apps/api/src/plugins/ai-itrade/admin-access/admin-business-access.service.ts',
      'apps/api/src/plugins/ai-itrade/admin-access/admin-business-access.test.ts','apps/api/src/plugins/ai-itrade/admin-access/types.ts',
      'apps/api/src/plugins/ai-itrade/admin-entry-audit.ts','apps/api/src/plugins/ai-itrade/ai-itrade-runtime.module.ts',
      'apps/api/src/plugins/ai-itrade/ai-itrade-plugin.ts','apps/api/src/plugin-runtime/plugin-manifest.ts','apps/api/src/menus/menu-availability.service.ts',
      'scripts/ai-itrade/b17-model-accounting.mjs','scripts/verification/itrade/b17-registration.mjs','scripts/verification/itrade/registration.mjs','--max-warnings=0'],
    ['scripts/verification/itrade/b17-registration.mjs'],'Exact root owner/registration scope lint; no unrelated stack upgrade'),
  ]},
  'IT-022-F': {title:'IT-B17-A 贸易PDF提取与源版本服务',prerequisites,steps:[
    check('actual-pdf-parser-producer-and-owner-contract',['pnpm','--filter','@aij/api','exec','node','--test','-r','ts-node/register','src/plugins/ai-itrade/trade-pdf-import/trade-pdf-import.test.ts'],[a+'/trade-pdf-import.test.ts'],'Actual PDFJS pages and strict serializer; port-doubles explicitly separated from root DB/HTTP'),
    check('scoped-strict',['pnpm','exec','tsc','-p',a+'/tsconfig.scoped.json'],[a+'/tsconfig.scoped.json'],'Exact candidate strict types'),
    check('scoped-lint',['pnpm','exec','eslint',a,'--max-warnings=0'],[a+'/index.ts'],'Exact candidate lint'),
  ]},
  'IT-039-B': {title:'IT-B17-C Admin活动与线索授权查询',prerequisites,steps:[
    check('original-source-query-and-safe-producer-contract',['pnpm','--filter','@aij/api','exec','node','--test','-r','ts-node/register','src/plugins/ai-itrade/admin-campaign-leads/admin-campaign-leads.test.ts'],[c+'/admin-campaign-leads.test.ts'],'Two feature permissions, original data projection, masked contacts and safe real serializers; DB checks performed by root later'),
    check('scoped-strict',['pnpm','exec','tsc','-p',c+'/tsconfig.json'],[c+'/tsconfig.json'],'Exact candidate strict types'),
    check('scoped-lint',['pnpm','exec','eslint',c,'--max-warnings=0'],[c+'/contracts.ts'],'Exact candidate lint'),
  ]},
};
