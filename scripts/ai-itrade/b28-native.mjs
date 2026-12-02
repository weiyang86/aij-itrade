// Real browser-login, original menu writes and relogin. No auth injection, model or lifecycle toggles.
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {browser} from './b22-browser-tools.mjs';
import {readSyntheticCredentials} from './test-seed.mjs';
import {createB16RootHttp} from './b16-root-http.mjs';
assert.deepEqual(process.argv.slice(2),['--execute']);
const page='2c49db21-3e49-4783-85cc-61a80dc61303',a=browser(page),base='http://127.0.0.1:4775',credentials=readSyntheticCredentials(),checks=[],pass=name=>{checks.push(name);console.log(name);};
const wait=selector=>a.cli(['wait','--page',page,'--selector',selector,'--timeout','15000']);
const activate=(name,selector)=>{const e=a.control('button',name,['保存节点','关闭'].includes(name)?undefined:selector);return a.cli(['click','--page',page,'--element',e.ref,'--expect-url',e.url]);};
const noErrors=()=>assert.deepEqual(a.evaluate('[...document.querySelectorAll("[role=alert]")].filter(e=>e.getClientRects().length&&!e.matches(".ant-alert-info,.ant-alert-success")).map(e=>e.textContent).filter(Boolean)'),[]);
function settleDialog(){a.evaluate('Promise.race([Promise.allSettled(document.getAnimations().filter(a=>a.effect?.target?.closest?.(".ant-modal,.ant-modal-mask,.ant-modal-wrap")).map(a=>a.finished)),new Promise(r=>setTimeout(r,450))]).then(()=>true)');}
async function login(){await h.assertOwnership();wait('input[autocomplete=username]');a.fill('用户名',credentials.admins[0].username);a.fill('密码',credentials.admins[0].password);activate(/^登\s*录$/);a.cli(['wait','--page',page,'--url','/admin','--timeout','15000']);wait('[aria-label="管理导航"]');}
function go(path,selector){a.cli(['goto','--page',page,'--url',base+path]);wait(selector);a.evaluate('document.fonts.ready.then(()=>true)');}
const h=await createB16RootHttp();let menuId,auditId,result;
try{
 a.cli(['goto','--page',page,'--url',base+'/login']);
 wait('input[autocomplete=username],button[class*="itLogout"]:not([disabled])');
 if(!a.cli(['snapshot','--page',page]).url.includes('/login')){wait('[aria-label="管理导航"]');await h.assertOwnership();activate('退出登录');}
 wait('input[autocomplete=username]');assert.doesNotMatch(a.evaluate('document.body.textContent'),/AIJ Foundation|开发底座|AIJ\s*底座/);assert.match(a.evaluate('document.title'),/AI-iTrade/);await login();
 pass('actual-project-branded-login-and-original-sysuser-browser-session');
 go('/admin/plugins/ai-itrade','[aria-label="业务管理入口"]');a.wait('当前有效记录总量');assert.ok(a.evaluate(`document.querySelectorAll('nav[aria-label="AI-iTrade 插件栏目"] a').length`)>5);noErrors();
 go('/auth/menus','.ant-table-tbody tr[data-row-key]');a.cli(['viewport','--page',page,'--width','1440','--height','1040']);
 activate('新增分组');wait('[role=dialog]');settleDialog();const name='B28 合成菜单验收 '+Date.now();a.fill('菜单名称',name);await h.assertOwnership();activate('保存节点','[role=dialog]');a.wait('菜单节点已保存');noErrors();
 menuId=(await h.sql('SELECT id FROM sys_menu WHERE title=$1 AND deleted_at IS NULL',[name])).rows[0]?.id;assert.ok(menuId);
 a.cli(['reload','--page',page]);a.wait(name);await h.assertOwnership();activate('退出登录');a.wait('登录管理中心');await login();go('/auth/menus','tr[data-row-key="'+menuId+'"]');a.wait(name);
 activate('编辑','tr[data-row-key="'+menuId+'"]');wait('[role=dialog]');settleDialog();a.fill('菜单名称',name+' 已核对');await h.assertOwnership();activate('保存节点','[role=dialog]');a.wait('菜单节点已保存');
 const row=(await h.sql('SELECT title FROM sys_menu WHERE id=$1 AND deleted_at IS NULL',[menuId])).rows[0];assert.equal(row.title,name+' 已核对');
 const auditRows=(await h.sql("SELECT id,action FROM audit_log WHERE module='menus' AND resource_id=$1 AND status='success'",[menuId])).rows;const audit=auditRows.map(row=>row.action);auditId=auditRows.find(row=>row.action==='menu_updated')?.id;assert.ok(auditId&&audit.includes('menu_created')&&audit.includes('menu_updated'));
 const removed=await h.http({actor:'admins.baseSupervisor',name:'b28_remove_own_synthetic_menu',path:'/admin/menus/'+menuId,method:'DELETE'});assert.equal(removed.status,200);assert.ok((await h.sql('SELECT deleted_at FROM sys_menu WHERE id=$1',[menuId])).rows[0].deleted_at);menuId=undefined;
 pass('native-menu-create-edit-original-audit-refresh-real-logout-login-and-own-record-cleanup');
 for(const [path,selector,text] of [
 ['/auth/overview','[aria-label="管理员授权统计"]','已读取当前授权快照'],['/auth/plugins','main .ant-table-tbody tr[data-row-key]','插件管理'],['/auth/tasks','main .ant-table','异步任务与事件'],
 ['/auth/ai/providers','main .ant-table','模型供应商'],['/auth/ai/models','main .ant-table','模型列表'],['/auth/ai/skills','main .ant-table','Skill 广场'],['/auth/ai/agents','main .ant-table','Agent 与模型绑定'],['/auth/ai/settings','[aria-label="AI 月度预算"]','AI 设置与预算'],
 ]){go(path,selector);a.wait(text);noErrors();assert.doesNotMatch(a.evaluate('document.body.textContent'),/AIJ Foundation|开发底座|AIJ\s*底座/);}
 go('/auth/audit-logs?auditId='+auditId,'[role=dialog] .ant-descriptions');a.wait(auditId);noErrors();activate(/^关\s*闭$/);
 pass('native-real-dto-pages-overview-plugins-runtime-ai-sections-and-precise-original-audit-deeplink');
 go('/admin/plugins/ai-itrade','[aria-label="业务管理入口"]');a.cli(['viewport','--page',page,'--width','390','--height','844']);activate('打开管理导航');wait('[role=dialog][aria-label="后台导航"]');a.cli(['keypress','--page',page,'--key','Tab']);assert.equal(a.evaluate('!!document.activeElement?.closest("[aria-label=后台导航]")'),true);a.cli(['keypress','--page',page,'--key','Escape']);assert.equal(a.evaluate('document.activeElement?.getAttribute("aria-label")'),'打开管理导航');noErrors();
 a.cli(['viewport','--page',page,'--width','1440','--height','1040']);const consoleEntries=a.cli(['console','--page',page,'--limit','50']).entries??[];assert.deepEqual(consoleEntries,[]);
 pass('actual-mobile-drawer-tab-escape-focus-return-and-clean-console');
 result={status:'PASS',at:new Date().toISOString(),sourceSha:JSON.parse(readFileSync('.artifacts/itrade-test/runtime.json')).sourceSha,checks,requests:h.calls,newModelRequests:0,consoleEntries,originalMenuAuditId:auditId,originalMenuAuditVerified:true,ownSyntheticMenuSoftDeleted:true};
}catch(error){result={status:'FAIL',at:new Date().toISOString(),reason:error.message,checks,requests:h.calls,ownSyntheticMenuId:menuId};process.exitCode=1;}
writeFileSync('.artifacts/itrade-test/B28-native.json',JSON.stringify(result,null,2),{mode:0o600});console.log(JSON.stringify({status:result.status,reason:result.reason,checks:checks.length}));
