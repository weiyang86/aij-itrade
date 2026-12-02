const effects={writes:['.artifacts/'],services:[],testDatabase:false,uniqueWriter:false};
const check=(id,command,verification)=>({id,kind:'check',command,files:[],verification:[verification],effects});
const prerequisites=[check('pinned-environment',[process.execPath,'scripts/verification/itrade/baseline-check.mjs','environment'],'Independent Node24/pnpm')];
export const b27Registration={
 'IT-049-F':{title:'IT-B27-M 跨境沟通前后台集成与真实验收',prerequisites,steps:[
  check('integrated-lifecycle-and-original-react',[process.execPath,'--test','apps/web/app/ai-itrade/_components/communication-center/center.test.mjs'],'Integrated producer/consumer, Strict Mode resume and late result fencing'),
  check('final-config-lint',[process.execPath,'scripts/verification/itrade/b27-checks.mjs','lint-a'],'Final Admin lifecycle and original protected owner'),
  check('final-client-lint',[process.execPath,'scripts/verification/itrade/b27-checks.mjs','lint-b'],'Final composed portal lifecycle'),
  check('original-business-gate',['pnpm','--filter','@aij/api','exec','node','--test','-r','ts-node/register','src/plugins/ai-itrade/business-access/business-access.test.ts'],'Original scoped event vocabulary, membership and transaction/commit checks'),
  check('actual-plugin-manifest-and-safe-routes',['pnpm','--filter','@aij/api','exec','node','--test','-r','ts-node/register','src/plugins/ai-itrade/admin-ledger/plugin-routes.test.ts'],'Actual imported runtime manifest; exact new path accepted and widened paths rejected'),
  check('original-shell-and-side-effect-fence',[process.execPath,'--test','apps/web/app/ai-itrade/_components/shell/shell.test.cjs','apps/web/app/ai-itrade/_host/side-effect-fence.test.mjs'],'Original navigation and stale response/download fences'),
  check('integration-tools-lint',['pnpm','exec','eslint','scripts/ai-itrade/b27-accounting.mjs','scripts/ai-itrade/b27-build.mjs','scripts/ai-itrade/b27-http.mjs','scripts/ai-itrade/b27-native.mjs','scripts/ai-itrade/b27-screens.mjs','scripts/ai-itrade/b9-test-http.mjs','scripts/verification/itrade/b27-checks.mjs','scripts/verification/itrade/b27-registration.mjs','apps/api/src/plugin-runtime/plugin-manifest.ts','apps/api/src/plugins/ai-itrade/admin-ledger/plugin-routes.test.ts','--max-warnings=0'],'Exact integration and original route-policy adaptation'),
  check('real-http-native-and-build',[process.execPath,'scripts/verification/itrade/b27-checks.mjs','evidence'],'Actual Admin/client config+CAS+original inquiry persistence/relogin, production compilation and zero new model calls'),
 ]},
 'IT-016-D':{title:'IT-B27-B 原型跨境沟通收件箱与回复辅助',prerequisites,steps:[
  check('actual-react-controller-and-contract',[process.execPath,'--test','apps/web/app/ai-itrade/_components/communication-center/center.test.mjs','apps/web/app/ai-itrade/_components/cross-border-communication/communication.test.mjs','apps/web/app/ai-itrade/_components/cross-border-communication/ssr.test.mjs'],'Actual producer and original inquiry CAS, readonly, stale identity, template conflict and React panes'),
  check('full-web-types',['pnpm','--filter','@aij/web','typecheck'],'Composed portal and Admin types'),
  check('exact-client-lint',[process.execPath,'scripts/verification/itrade/b27-checks.mjs','lint-b'],'Isolated client and original host wiring'),
 ]},
 'IT-016-C':{title:'IT-B27-A 跨境沟通配置与后台管理闭环',prerequisites,steps:[
  check('configuration-producer-and-original-owner',['pnpm','--filter','@aij/api','exec','node','--test','-r','ts-node/register','src/plugins/ai-itrade/communication-settings/settings.test.ts','src/plugins/ai-itrade/plugin-settings/plugin-settings.test.ts','src/plugins/ai-itrade/b15-settings-bridge.test.ts'],'Actual producer/client projection, strict settings, static guard, protected original config CAS and commit fences'),
  check('full-api-types',['pnpm','--filter','@aij/api','typecheck'],'Complete composed API and test types'),
  check('full-web-types',['pnpm','--filter','@aij/web','typecheck'],'Complete Admin configuration types'),
  check('exact-lint',[process.execPath,'scripts/verification/itrade/b27-checks.mjs','lint-a'],'Exact protected config/Admin paths'),
 ]},
};
