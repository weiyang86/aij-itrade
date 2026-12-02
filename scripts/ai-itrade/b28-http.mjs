// Synthetic local acceptance. Every request/query passes the original 55440 target guard.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {createB16RootHttp} from './b16-root-http.mjs';
assert.deepEqual(process.argv.slice(2),['--execute']);
const sourceSha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),runtime=JSON.parse(readFileSync('.artifacts/itrade-test/runtime.json'));assert.equal(runtime.sourceSha,sourceSha);
const build=JSON.parse(readFileSync('.artifacts/itrade-test/B28-build.json'));
assert.equal(createHash('sha256').update(JSON.stringify(build.changedApplicationInputs.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))).digest('hex'),build.inputSha256);
const h=await createB16RootHttp(),checks=[],pass=name=>{checks.push(name);console.log(name);};let result;
async function send(name,path,status=200,actor='admins.baseSupervisor',method='GET',body){const response=await h.http({name,path,actor,method,body});assert.equal(response.status,status,name);assert.equal(response.envelope.success,status<400,name);if(status>=400){assert.equal(response.envelope.data,null);assert.equal(response.headers['content-disposition'],undefined);}else assert.match(response.headers['cache-control']??'',/(?:^|,\s*)no-store(?:,|$)/);return response.envelope.data;}
try{
 const menus=await send('b28_my_menus','/admin/menus/my'),flat=nodes=>nodes.flatMap(node=>[...(node.path?[node]:[]),...flat(node.children)]),paths=flat(menus).map(row=>row.path);
 for(const path of ['/auth/overview','/auth/menus','/auth/plugins','/auth/tasks','/auth/ai/providers','/auth/ai/models','/auth/ai/skills','/auth/ai/agents','/auth/ai/settings','/admin/plugins/ai-itrade/communication-settings'])assert.ok(paths.includes(path),path);
 const bindings=await send('b28_bindings','/admin/menus/bindings');assert.ok(bindings.every(row=>row.path===row.key&&typeof row.permissionCode==='string'&&typeof row.available==='boolean'));
 const catalog=await send('b28_catalog','/admin/menus/catalog');assert.ok(catalog.mapping.length>=bindings.length);assert.ok(catalog.mapping.every(row=>row.declaredPath));
 pass('actual-server-menu-discovery-original-grants-and-production-binding-contract');
 const overview=await send('b28_overview','/admin/authorization/overview?page=1&pageSize=10');assert.equal(overview.pageSize,10);assert.equal(overview.page,1);assert.ok(overview.items.length>0);assert.equal(overview.items.length,Math.min(overview.total,10));
 const counts=(await h.sql("SELECT count(*)::int AS total, count(*) FILTER(WHERE status='active')::int AS active, count(*) FILTER(WHERE status='disabled')::int AS disabled FROM sys_user WHERE deleted_at IS NULL")).rows[0];assert.equal(overview.summary.totalAccounts,counts.total);assert.equal(overview.summary.activeAccounts,counts.active);assert.equal(overview.summary.disabledAccounts,counts.disabled);
 for(const item of overview.items){assert.ok(Array.isArray(item.effectivePermissions)&&Array.isArray(item.assignedRoles));if(item.status!=='active')assert.deepEqual(item.effectivePermissions,[]);}
 assert.doesNotMatch(JSON.stringify(overview),/passwordHash|accessToken|csrfToken/);
 const empty=await send('b28_overview_empty','/admin/authorization/overview?page=1&pageSize=10&q=NONEXISTENT-B28-USER');assert.equal(empty.total,0);assert.deepEqual(empty.items,[]);
 pass('real-sysuser-overview-nonempty-empty-page-and-original-database-recalculation');
 const plugins=await send('b28_plugins','/admin/plugins');assert.ok(plugins.available.length>0&&plugins.installations.length>0);const plugin=plugins.available.find(row=>row.code==='ai-itrade');assert.ok(plugin);assert.ok(Array.isArray(plugin.frontendRoutes)&&Array.isArray(plugin.capabilities.jobs));
 for(const action of ['install','enable','disable']){const check=await send('b28_check_'+action,'/admin/plugins/ai-itrade/check?action='+action);assert.equal(check.action,action);assert.equal(check.recheckedOnWrite,true);assert.ok(Array.isArray(check.reasons));assert.equal(check.runtime.hotLoad,false);}
 for(const kind of ['jobs','outbox']){const page=await send('b28_'+kind,'/admin/runtime/'+kind+'?page=1&pageSize=10');assert.equal(page.page,1);assert.equal(page.pageSize,10);assert.ok(Array.isArray(page.items));assert.doesNotMatch(JSON.stringify(page),/"lastError"|"payload"/);}
 const ai=await send('b28_ai_configuration','/admin/ai/center/configuration');for(const kind of ['providers','models','skills','agents'])assert.ok(Array.isArray(ai.catalog[kind]));assert.ok(Number.isInteger(ai.version));
 pass('original-plugin-catalog-readonly-preflight-runtime-and-single-ai-configuration-owner');
 for(const [i,path] of ['/admin/menus','/admin/menus/bindings','/admin/authorization/overview','/admin/plugins','/admin/runtime/jobs','/admin/ai/center/configuration'].entries()){
 await send('b28_anonymous_'+i,path,401,'anonymous');await send('b28_outsider_'+i,path,403,'admins.outsider');}
 const outsideMenus=await send('b28_outsider_menus','/admin/menus/my',200,'admins.outsider');assert.deepEqual(outsideMenus,[]);
 await send('b28_member_not_admin','/admin/authorization/overview',401,'clients.author');
 await send('b28_overview_bad_query','/admin/authorization/overview?workspaceId=forged',400);
 await send('b28_preflight_bad_query','/admin/plugins/ai-itrade/check?action=enable&role=admin',400);
 await send('b28_preflight_bad_action','/admin/plugins/ai-itrade/check?action=execute',400);
 await send('b28_preflight_unknown','/admin/plugins/unknown-plugin/check?action=enable',404);
 const context=await send('b28_project_context','/plugins/ai-itrade/admin/context');assert.equal(context.identity.id,h.fixture.admins.baseSupervisor.id);assert.equal(context.plugin.code,'ai-itrade');
 pass('real-401-403-client-sysuser-separation-no-implicit-grant-and-strict-input');
 result={status:'PASS',sourceSha,checks,requests:h.calls,authorizedMenuPaths:paths,counts,overviewVersion:overview.generatedAt,configurationVersion:ai.version,pluginOperationsExecuted:0,newModelRequests:0};
}catch(error){result={status:'FAIL',sourceSha,reason:error.message,checks,requests:h.calls};process.exitCode=1;}
writeFileSync('.artifacts/itrade-test/B28-http.json',JSON.stringify(result,null,2),{mode:0o600});console.log(JSON.stringify({status:result.status,reason:result.reason,checks:checks.length,requests:result.requests.length}));
