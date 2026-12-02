import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const mode=process.argv[2];
if(mode==='lint-a')execFileSync('pnpm',['exec','eslint','apps/api/src/plugins/ai-itrade/communication-settings/','apps/api/src/configuration/configuration-policy.ts','apps/api/src/configuration/configuration.service.ts','apps/api/src/plugins/ai-itrade/ai-itrade-runtime.module.ts','apps/api/src/plugins/ai-itrade/ai-itrade-plugin.ts','apps/api/src/plugins/ai-itrade/business-access/business-access.service.ts','apps/web/app/admin/plugins/ai-itrade/_components/communication-settings/','apps/web/app/admin/plugins/ai-itrade/communication-settings/','apps/web/app/admin/plugins/ai-itrade/_components/plugin-settings/plugin-settings.tsx','--max-warnings=0'],{stdio:'inherit'});
else if(mode==='lint-b')execFileSync('pnpm',['exec','eslint','apps/web/app/ai-itrade/_components/communication-center/','apps/web/app/ai-itrade/_host/business-workspace-host.tsx','apps/web/app/ai-itrade/_host/portal-workspace-content.tsx','--max-warnings=0'],{stdio:'inherit'});
else if(mode==='evidence'){
 for(const name of ['http','native','build','accounting'])assert.equal(JSON.parse(readFileSync('.artifacts/itrade-test/B27-'+name+'.json')).status,'PASS');
 const build=JSON.parse(readFileSync('.artifacts/itrade-test/B27-build.json'));
 assert.equal(createHash('sha256').update(JSON.stringify(build.changedApplicationInputs.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))).digest('hex'),build.inputSha256);
 assert.equal(JSON.parse(readFileSync('.artifacts/itrade-test/B27-accounting.json')).newModelRequests,0);
}else throw Error('Unknown B27 check');
