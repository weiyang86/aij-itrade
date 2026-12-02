const effects={writes:['.artifacts/'],services:[],testDatabase:false,uniqueWriter:false};
const check=(id,command,verification)=>({id,kind:'check',command,files:[],verification:[verification],effects});
const tests=(id,paths)=>check(id,[process.execPath,'--test',...paths],'Actual original React/controller contracts; no paid calls or DB mutations');
const lint=part=>check('exact-lint-'+part,[process.execPath,'scripts/verification/itrade/b29-checks.mjs','lint-'+part],'Exact bounded presentation and host paths');
const root='apps/web/app/ai-itrade/';
const prerequisites=[check('pinned-project-environment',[process.execPath,'scripts/verification/itrade/baseline-check.mjs','environment'],'Original independent Node24 and locked pnpm')];
export const b29Registration={
 'IT-051-A':{title:'IT-B29-A 后台导航去重与客户品牌文案',steps:[tests('navigation-brand-and-original-authorized-input',['apps/web/app/components/itrade-admin-shell/frame.test.mjs',root+'_host/portal-display.test.mjs']),lint('a')]},
 'IT-051-B':{title:'IT-B29-B 营销步骤前置提示与历史工具收拢',steps:[tests('marketing-guards-and-retained-editors',[root+'_components/marketing-workbench/marketing-workbench.test.mjs',root+'_components/marketing-workbench/marketing-tasks.test.mjs',root+'_components/marketing-workbench/marketing-generation.test.mjs',root+'_components/marketing-plan/contract.test.mjs']),lint('b')]},
 'IT-051-C':{title:'IT-B29-C 活动线索流程与营销协作引导',steps:[tests('original-campaign-lead-and-assignment-owners',[root+'_host/b8-client-modules/campaign-workspace.test.mjs',root+'_components/campaign-workbench/campaign-workbench.test.mjs',root+'_components/campaign-review/campaign-review.test.mjs',root+'_components/campaign-publication/campaign-publication.test.mjs',root+'_components/marketing-collaboration/collaboration.test.mjs']),lint('c')]},
 'IT-051-M':{title:'IT-B29-M 客户体验修正集成验收',steps:[check('full-web-types',['pnpm','--filter','@aij/web','typecheck'],'Composed application, original owner props and AntD types'),check('real-browser-evidence',[process.execPath,'scripts/verification/itrade/b29-checks.mjs','evidence'],'Built source fingerprints, real pages/interaction and zero paid calls'),check('tooling-lint',['pnpm','exec','eslint','scripts/verification/itrade/b29-registration.mjs','scripts/verification/itrade/b29-checks.mjs','scripts/ai-itrade/b29-build.mjs','scripts/ai-itrade/b29-native.mjs','scripts/ai-itrade/b29-screens.mjs','scripts/ai-itrade/b29-accounting.mjs','--max-warnings=0'],'Acceptance tooling')]},
};
for(const card of Object.values(b29Registration))card.prerequisites=prerequisites;
