import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const mode=process.argv[2];
const paths={
 a:['apps/api/src/authorization-overview/','apps/api/src/menus/','apps/api/src/plugin-runtime/plugin-catalog.ts','apps/api/src/plugin-runtime/plugin-lifecycle.service.ts','apps/api/src/plugin-runtime/plugin-transition-check.ts','apps/api/src/plugin-runtime/plugin-management.controller.ts','apps/api/src/plugin-runtime/plugin-management.dto.ts','apps/api/src/app.module.ts','apps/web/app/components/admin-menus.tsx','apps/web/app/components/admin-plugins.tsx','apps/web/app/components/admin-plugins.helpers.ts','apps/web/app/components/admin-runtime-operations.tsx','apps/web/app/components/admin-authorization-overview.tsx','apps/web/app/components/admin-authorization-overview.helpers.ts','apps/web/app/auth/overview/','apps/web/app/auth/menus/','apps/web/app/auth/plugins/','apps/web/app/auth/tasks/'],
 b:['apps/web/app/components/admin-ai-center.tsx','apps/web/app/auth/ai/'],
 c:['apps/web/app/components/admin-audit-logs.tsx','apps/web/app/auth/audit-logs/page.tsx','apps/web/app/components/admin-auth.tsx','apps/web/app/components/admin-shell.tsx','apps/web/app/components/itrade-admin-workspace.tsx','apps/web/app/components/itrade-admin-shell/ITradeAdminFrame.tsx','apps/web/app/components/itrade-admin-shell/menu-tree.ts','apps/web/app/admin/plugins/ai-itrade/project-host.tsx','apps/web/app/layout.tsx','apps/web/app/page.tsx'],
};
if(mode?.startsWith('lint-')&&paths[mode.slice(5)])execFileSync('pnpm',['exec','eslint',...paths[mode.slice(5)],'--max-warnings=0'],{stdio:'inherit'});
else if(mode==='evidence'){
 for(const name of ['http','native','build','accounting'])assert.equal(JSON.parse(readFileSync('.artifacts/itrade-test/B28-'+name+'.json')).status,'PASS',name);
 const build=JSON.parse(readFileSync('.artifacts/itrade-test/B28-build.json'));
 assert.equal(createHash('sha256').update(JSON.stringify(build.changedApplicationInputs.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))).digest('hex'),build.inputSha256);
 assert.equal(JSON.parse(readFileSync('.artifacts/itrade-test/B28-accounting.json')).newModelRequests,0);
}else throw Error('Unknown B28 check');
