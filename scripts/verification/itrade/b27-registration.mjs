const effects={writes:['.artifacts/'],services:[],testDatabase:false,uniqueWriter:false};
const check=(id,command,verification)=>({id,kind:'check',command,files:[],verification:[verification],effects});
const prerequisites=[check('pinned-environment',[process.execPath,'scripts/verification/itrade/baseline-check.mjs','environment'],'Independent Node24/pnpm')];
export const b27Registration={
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
