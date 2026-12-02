import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const root='apps/web/app/';
const paths={
 a:['components/itrade-admin-shell/menu-tree.ts','components/itrade-admin-shell/ITradeAdminFrame.tsx','components/itrade-admin-shell/frame.test.mjs','ai-itrade/_components/shell/display-brand.ts','ai-itrade/_components/shell/ITradeShell.tsx','ai-itrade/_host/portal-display.test.mjs','admin/plugins/ai-itrade/project-host.tsx','admin/plugins/ai-itrade/_components/communication-settings/panel.tsx'],
 b:['ai-itrade/_components/marketing-workbench/marketing-workbench.tsx','ai-itrade/_components/marketing-workbench/marketing-tasks-panel.tsx','ai-itrade/_components/marketing-workbench/marketing-tasks.test.mjs','ai-itrade/_components/marketing-workbench/types.ts','ai-itrade/_components/marketing-plan/panel.tsx'],
 c:['ai-itrade/_host/business-workspace-host.tsx','ai-itrade/_host/b8-client-modules/campaign-workspace-contents.tsx','ai-itrade/_host/b8-client-modules/marketing-publication-stage.tsx','ai-itrade/_host/marketing-collaboration-host.tsx','ai-itrade/_host/collaboration-record-picker.tsx','ai-itrade/_components/marketing-collaboration/panel.tsx','ai-itrade/_components/campaign-workbench/campaign-workbench.tsx','ai-itrade/_components/campaign-review/campaign-review.tsx','ai-itrade/_components/campaign-publication/campaign-publication-panel.tsx'],
};
const mode=process.argv[2];
if(mode?.startsWith('lint-')&&paths[mode.slice(5)])execFileSync('pnpm',['exec','eslint',...paths[mode.slice(5)].map(p=>root+p),'--max-warnings=0'],{stdio:'inherit'});
else if(mode==='evidence'){
 for(const name of ['build','native'])assert.equal(JSON.parse(readFileSync('.artifacts/itrade-test/B29-'+name+'.json')).status,'PASS',name);
 const build=JSON.parse(readFileSync('.artifacts/itrade-test/B29-build.json'));
 assert.equal(createHash('sha256').update(JSON.stringify(build.changedApplicationInputs.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))).digest('hex'),build.inputSha256);
 assert.equal(JSON.parse(readFileSync('.artifacts/itrade-test/B29-native.json')).newModelRequests,0);
}else throw Error('Unknown B29 check');
