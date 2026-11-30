// Root-only real C/D owner acceptance. All SQL enters the existing target/container/volume guard.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {createB9TestHttp} from './b9-test-http.mjs';
import {withTestDatabase} from './test-database.mjs';
import {temporaryAuditFault} from './b11-publication-acceptance/temporary.mjs';
assert.deepEqual(process.argv.slice(2),['--execute']);
const h=await createB9TestHttp(),require=createRequire(import.meta.url);
require('ts-node').register({project:resolve(h.root,'apps/web/app/ai-itrade/_components/personal-preferences/tsconfig.json'),transpileOnly:true,compilerOptions:{module:'commonjs',moduleResolution:'node'}});
const {parsePluginSettingsSnapshot}=require('../../apps/web/app/admin/plugins/ai-itrade/_components/plugin-settings/contract.ts');
const {validatePersonalPreferences}=require('../../apps/web/app/ai-itrade/_components/personal-preferences/model.ts');
const git=args=>execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();
const runtime=JSON.parse(readFileSync(resolve(h.root,'.artifacts/itrade-test/runtime.json'),'utf8'));assert.equal(git(['status','--porcelain']),'');assert.equal(git(['rev-parse','HEAD']),runtime.sourceSha);
const c='/admin/plugins/ai-itrade/plugin-settings',d='/client/plugins/ai-itrade/personal-preferences',portal='/client/plugins/ai-itrade/portal-settings';
const cChecks=[],dChecks=[],cleanup=[],passC=name=>cChecks.push({name,status:'PASS'}),passD=name=>dChecks.push({name,status:'PASS'});
const identity=i=>({projectId:h.projectId,memberId:h.actor(i).id});
const cp=async(name,body,status=200)=>h.admin(name,c,status,{method:'PUT',body});
const dp=async(name,body,status=200,actor=0)=>h.client(actor,name,d,status,{method:'PUT',body});
const readC=async name=>parsePluginSettingsSnapshot((await h.admin(name,c,200)).data);
const readD=async(name,actor=0)=>validatePersonalPreferences((await h.client(actor,name,d,200)).data,identity(actor));
let stage='ready',fault,permissionFault,configFault,memberFault,pluginFault,disabled=false,result,second;
async function restorePermission(){if(!permissionFault)return;const x=permissionFault;assert.equal((await h.sql("UPDATE sys_permission SET status='active',updated_at=$3::timestamp WHERE id=$1 AND status='disabled' AND updated_at=$2::timestamp RETURNING id",[x.id,x.marker,x.before])).rowCount,1);permissionFault=null;cleanup.push({name:'permission-exact-current-marker',status:'REMOVED_EXACT'});}
async function restoreConfig(){if(!configFault)return;const x=configFault;assert.equal((await h.sql('UPDATE scoped_config SET config_value=$3,updated_at=$4::timestamp WHERE id=$1 AND config_value=$5 AND updated_at=$2::timestamp RETURNING id',[x.id,x.marker,x.value,x.before,'{}'])).rowCount,1);configFault=null;cleanup.push({name:'corrupt-config-exact-current-marker',status:'REMOVED_EXACT'});}
async function restoreMember(){if(!memberFault)return;const x=memberFault;assert.equal((await h.sql('UPDATE client_workspace_membership SET disabled_at=NULL WHERE id=$1 AND disabled_at=$2::timestamp RETURNING id',[x.id,x.marker])).rowCount,1);memberFault=null;cleanup.push({name:'membership-exact-current-marker',status:'REMOVED_EXACT'});}
async function restorePlugin(){if(!pluginFault)return;const x=pluginFault;assert.equal((await h.sql("UPDATE plugin_installation SET status='enabled',updated_at=$3::timestamp WHERE id=$1 AND status='installed' AND updated_at=$2::timestamp RETURNING id",[x.id,x.marker,x.before])).rowCount,1);pluginFault=null;cleanup.push({name:'plugin-exact-current-marker',status:'REMOVED_EXACT'});}
try{
 await h.anonymous('settings_ready','/ready',200);for(const i of [0,1])await h.login(i);
 const project=(await h.sql('SELECT name FROM project_profile WHERE id=$1',[h.projectId])).rows[0];assert.ok(project);
 stage='real_scoped_configuration_and_client_default';
 let current=await readC('settings_original_read');assert.equal(current.canChangeLifecycle,false);assert.equal(current.lifecycle.status,'enabled');
 const wanted={projectDisplayName:'B15 合成贸易门户',defaultBusinessLanguage:'vi',hiddenClientModules:['marketing-tasks']};
 current=parsePluginSettingsSnapshot((await cp('settings_save',{...wanted,expectedVersion:current.version})).data);assert.equal(current.source,'saved');assert.ok(current.auditLogId);
 assert.deepEqual((await readC('settings_refresh')).settings,wanted);
 const ctx=(await h.client(0,'settings_client_context',portal,200)).data;assert.equal(ctx.memberId,h.actor(0).id);assert.equal(ctx.projectId,h.projectId);assert.equal(ctx.projectName,project.name);assert.deepEqual(ctx.portal.settings,wanted);
 const firstD=await readD('preferences_project_default');assert.equal(firstD.source,'project-default');assert.equal(firstD.revision,0);assert.equal(firstD.defaultBusinessLanguage,'vi');
 assert.equal((await h.sql('SELECT member_id FROM ai_itrade_personal_preference WHERE project_id=$1 AND member_id=$2',[h.projectId,h.actor(0).id])).rowCount,0,'Reading defaults must not create a personal row');
 const config=(await h.sql("SELECT id,scope,scope_id,plugin_code,value_type,is_public,sensitive,status,version FROM scoped_config WHERE scope='project' AND scope_id=$1 AND plugin_code='ai-itrade' AND config_key='itrade.portal.settings'",[h.projectId])).rows[0];assert.ok(config);assert.equal(config.version,current.version);assert.equal(config.value_type,'string');assert.equal(config.is_public,false);assert.equal(config.sensitive,false);assert.equal(config.status,'active');
 assert.equal((await h.sql("SELECT ch.id FROM configuration_change ch JOIN audit_log a ON a.id=ch.audit_log_id WHERE ch.config_id=$1 AND ch.config_version=$2 AND ch.scope='project' AND ch.scope_id=$3 AND ch.plugin_code='ai-itrade' AND a.id=$4 AND a.module='configuration' AND a.action='scoped_config_updated' AND a.status='success'",[config.id,current.version,h.projectId,current.auditLogId])).rowCount,1);
 passC('original_scoped_config_change_and_audit_persist_with_current_project_client_projection_and_no_identity_rename');
 passD('real_project_default_read_needs_no_personal_row_or_client_supplied_scope');
 stage='configuration_rejections_cas_and_current_permission';
 await h.anonymous('settings_anonymous',c,401);await h.client(0,'settings_client_not_admin',c,401);
 await cp('settings_unknown_credentials',{...wanted,expectedVersion:current.version,apiKey:'synthetic-not-a-key'},400);
 await cp('settings_forged_project',{...wanted,expectedVersion:current.version,projectId:'other-project'},400);
 await cp('settings_unsupported_language',{...wanted,expectedVersion:current.version,defaultBusinessLanguage:'ar'},400);
 await cp('settings_stale_version',{...wanted,expectedVersion:current.version-1},409);
 await h.admin('settings_generic_resolve_denied','/admin/scoped-configs/itrade.portal.settings/resolved',403);
 await h.admin('settings_generic_write_denied','/admin/scoped-configs/itrade.portal.settings',403,{method:'PUT',body:{scope:'project',configValue:'{}',valueType:'string',isPublic:false,status:'active',expectedVersion:current.version}});
 const competing=await Promise.all([cp('settings_concurrent_a',{...wanted,expectedVersion:current.version,defaultBusinessLanguage:'en'},[200,409]),cp('settings_concurrent_b',{...wanted,expectedVersion:current.version,defaultBusinessLanguage:'th'},[200,409])]);assert.deepEqual(competing.map(x=>x.response.status).sort(),[200,409]);
 current=await readC('settings_after_concurrent');current=parsePluginSettingsSnapshot((await cp('settings_stable_after_cas',{...wanted,expectedVersion:current.version})).data);
 const p=(await h.sql("SELECT id,updated_at::text AS before FROM sys_permission WHERE permission_code='admin.config.manage' AND status='active'")).rows[0];assert.ok(p);permissionFault={...p,marker:new Date().toISOString()};
 assert.equal((await h.sql("UPDATE sys_permission SET status='disabled',updated_at=$2::timestamp WHERE id=$1 AND status='active' AND updated_at::text=$3 RETURNING id",[p.id,permissionFault.marker,p.before])).rowCount,1);await h.admin('settings_permission_revoked',c,403);await restorePermission();
 passC('anonymous_client_token_forged_scope_invalid_whitelist_generic_bypass_cas_and_live_original_rbac_rejections');
 stage='config_audit_failure_and_corrupt_row_fail_closed';
 fault=temporaryAuditFault(withTestDatabase,[h.invocation+'_settings_audit_fault'],cleanup,{module:'configuration'});await fault.install();await cp('settings_audit_fault',{...wanted,projectDisplayName:'不能提交的合成配置',expectedVersion:current.version},503);await fault.remove();fault=null;
 assert.equal((await readC('settings_audit_rollback_read')).version,current.version);
 assert.equal((await h.sql("SELECT id FROM audit_log WHERE status='success' AND request_summary->>'correlationId'=$1",[h.invocation+'_settings_audit_fault'])).rowCount,0);
 const original=(await h.sql('SELECT config_value,updated_at::text AS before FROM scoped_config WHERE id=$1',[config.id])).rows[0];configFault={id:config.id,value:original.config_value,before:original.before,marker:new Date().toISOString()};
 assert.equal((await h.sql("UPDATE scoped_config SET config_value='{}',updated_at=$2::timestamp WHERE id=$1 AND config_value=$3 AND updated_at::text=$4 RETURNING id",[config.id,configFault.marker,original.config_value,original.before])).rowCount,1);
 await h.admin('settings_corrupt_no_default',c,503);await h.client(0,'settings_client_corrupt_no_default',portal,503);await h.client(0,'preferences_corrupt_project_no_fallback',d,503);await restoreConfig();
 assert.deepEqual((await readC('settings_after_exact_fault_cleanup')).settings,wanted);passC('real_audit_failure_rolls_config_change_back_and_corrupt_existing_row_never_becomes_default');
 stage='personal_preferences_real_cas_identity_and_project_priority';
 let pref=validatePersonalPreferences((await dp('preferences_save',{expectedRevision:firstD.revision,uiLocale:'en',defaultBusinessLanguage:'th'})).data,identity(0));assert.equal(pref.source,'personal');assert.equal(pref.revision,1);
 assert.deepEqual(await readD('preferences_refresh'),pref);const other=await readD('preferences_other_member',1);assert.equal(other.revision,0);assert.equal(other.uiLocale,'zh');
 await h.anonymous('preferences_anonymous',d,401);await dp('preferences_forged_member',{expectedRevision:pref.revision,uiLocale:'vi',defaultBusinessLanguage:'vi',memberId:h.actor(1).id},400);
 await h.client(1,'preferences_cannot_select_another_member',d+'?memberId='+h.actor(0).id,400);await dp('preferences_forged_project',{expectedRevision:pref.revision,uiLocale:'vi',defaultBusinessLanguage:'vi',projectId:'foreign'},400);
 await dp('preferences_unsupported_language',{expectedRevision:pref.revision,uiLocale:'en-US',defaultBusinessLanguage:'vi'},400);
 const p2=await Promise.all([dp('preferences_concurrent_a',{expectedRevision:pref.revision,uiLocale:'id',defaultBusinessLanguage:'th'},[200,409]),dp('preferences_concurrent_b',{expectedRevision:pref.revision,uiLocale:'vi',defaultBusinessLanguage:'th'},[200,409])]);assert.deepEqual(p2.map(x=>x.response.status).sort(),[200,409]);pref=await readD('preferences_after_concurrent');
 current=parsePluginSettingsSnapshot((await cp('settings_change_default_only',{...wanted,defaultBusinessLanguage:'id',expectedVersion:current.version})).data);
 assert.equal((await readD('preferences_personal_beats_project')).defaultBusinessLanguage,'th');assert.equal((await readD('preferences_unset_uses_new_project',1)).defaultBusinessLanguage,'id');
 current=parsePluginSettingsSnapshot((await cp('settings_restore_our_display_default',{...wanted,expectedVersion:current.version})).data);
 const member=(await h.sql("SELECT id FROM client_workspace_membership WHERE member_id=$1 AND workspace_id=$2 AND disabled_at IS NULL AND removed_at IS NULL AND deleted_at IS NULL AND status='active'",[h.actor(1).id,h.fixture.enterprises[0].workspaceId])).rows[0];assert.ok(member);memberFault={id:member.id,marker:new Date().toISOString()};
 assert.equal((await h.sql('UPDATE client_workspace_membership SET disabled_at=$2::timestamp WHERE id=$1 AND disabled_at IS NULL RETURNING id',[member.id,memberFault.marker])).rowCount,1);
 assert.equal((await readD('preferences_without_valid_enterprise_membership',1)).memberId,h.actor(1).id);await restoreMember();
 passD('real_self_persistence_other_account_isolation_unknown_authority_rejections_concurrent_409_personal_priority_and_no_enterprise_dependency');
 stage='personal_audit_rollback_and_lifecycle_recheck';
 fault=temporaryAuditFault(withTestDatabase,[h.invocation+'_preferences_audit_fault'],cleanup,{module:'ai-itrade'});await fault.install();await dp('preferences_audit_fault',{expectedRevision:pref.revision,uiLocale:'zh',defaultBusinessLanguage:'zh'},503);await fault.remove();fault=null;assert.deepEqual(await readD('preferences_audit_rollback'),pref);
 const installation=(await h.sql("SELECT id,updated_at::text AS before FROM plugin_installation WHERE project_id=$1 AND plugin_code='ai-itrade' AND status='enabled'",[h.projectId])).rows[0];assert.ok(installation);pluginFault={...installation,marker:new Date().toISOString()};
 assert.equal((await h.sql("UPDATE plugin_installation SET status='installed',updated_at=$2::timestamp WHERE id=$1 AND status='enabled' AND updated_at::text=$3 RETURNING id",[installation.id,pluginFault.marker,installation.before])).rowCount,1);
 await h.client(0,'preferences_plugin_unavailable',d,404);await h.admin('settings_plugin_unavailable',c,404);await restorePlugin();
 passC('original_plugin_runtime_rejects_when_not_enabled_and_lifecycle_is_not_changed_by_settings_api');passD('original_audit_and_preferences_share_one_real_transaction_and_current_plugin_is_rechecked');
 stage='original_account_revocation_relogin_and_audit_readback';
 await h.setActorStatus(0,'disabled','preferences_disable_original_account');disabled=true;await h.client(0,'preferences_disabled_old_session',d,401);
 await h.setActorStatus(0,'active','preferences_reenable_original_account');disabled=false;await h.client(0,'preferences_reenabled_old_session',d,401);await h.login(0,true);assert.deepEqual(await readD('preferences_real_relogin'),pref);
 const audit=(await h.sql("SELECT action,status,request_summary->>'correlationId' AS cid FROM audit_log WHERE module='ai-itrade' AND action='personal-preferences.save' AND resource_id=$1 AND status='success'",[JSON.stringify([h.projectId,h.actor(0).id])])).rows;assert.equal(audit.length,pref.revision);assert.ok(audit.every(x=>x.cid));
 assert.equal((await h.sql('SELECT project_id,member_id FROM ai_itrade_personal_preference WHERE project_id=$1 AND member_id=$2',[h.projectId,h.actor(0).id])).rowCount,1);
 passD('original_account_disable_invalidates_old_session_reenable_does_not_revive_it_real_relogin_and_original_cid_audit');
 await h.admin('settings_admin_logout','/auth/logout',200,{method:'POST'});await h.admin('settings_admin_old_session',c,401);
 second=await createB9TestHttp();const reloaded=parsePluginSettingsSnapshot((await second.admin('settings_admin_relogin_read',c,200)).data);assert.equal(reloaded.version,current.version);assert.deepEqual(reloaded.settings,wanted);passC('real_sysuser_logout_old_session_401_and_relogin_persistent_configuration');
 assert.equal((await h.sql('SELECT name FROM project_profile WHERE id=$1',[h.projectId])).rows[0].name,project.name);assert.equal(git(['status','--porcelain']),'');assert.equal(git(['rev-parse','HEAD']),runtime.sourceSha);
 h.persist('B15-settings-reference.json',{configId:config.id,currentSettings:current,preferences:pref,sourceSha:runtime.sourceSha});
 result={status:'PASS',sourceSha:runtime.sourceSha,cChecks,dChecks,requests:[...h.requests,...second.requests],modelRequests:0,lifecycleStateFault:'temporary exact pretest-state fault; no lifecycle feature acceptance',export:'not_added'};
}catch(error){result={status:'FAIL',stage,reason:error.message,sourceSha:runtime.sourceSha,cChecks,dChecks,requests:[...h.requests,...(second?.requests??[])]};process.exitCode=1;}
finally{
 try{await fault?.remove();await restorePermission();await restoreConfig();await restoreMember();await restorePlugin();if(disabled)await h.setActorStatus(0,'active','preferences_cleanup_original_account');}
 catch(error){result={...result,status:'FAIL',cleanupFailure:error.message};process.exitCode=1;}
 result.cleanup=cleanup;
 for(const [name,checks] of [['C',cChecks],['D',dChecks]])writeFileSync(resolve(h.root,'.artifacts/itrade-test/B15-'+name+'-http.json'),JSON.stringify({...result,checks},null,2));
 console.log(JSON.stringify({status:result.status,stage:result.stage,cChecks:cChecks.length,dChecks:dChecks.length,requests:result.requests.length,reason:result.reason,cleanupFailure:result.cleanupFailure,sourceSha:runtime.sourceSha}));
}
