import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { readSyntheticCredentials } from "./test-seed.mjs";
import { createB34Http } from "./b34-http-tools.mjs";
import { createB9TestHttp } from "./b9-test-http.mjs";
assert.deepEqual(process.argv.slice(2),["--execute"]);
const file=".artifacts/itrade-test/B47/http.json";assert.equal(existsSync(file),false,"Read checkpoint before repeating writes");
const result={status:"IN_PROGRESS",calls:[],checks:[],newModelRequests:0,at:new Date().toISOString()},save=()=>writeFileSync(file,JSON.stringify(result,null,2),{mode:0o600});
const r=createB34Http(result.calls),accounts=readSyntheticCredentials(),h=await createB9TestHttp(),enterpriseId=h.fixture.enterprises[0].id;
try {
  const login=await r("b47_admin_login","/auth/browser-login",200,{method:"POST",browser:true,body:{username:accounts.admins[0].username,password:accounts.admins[0].password}});
  const cookie=login.cookie,session=await r("b47_admin_session","/auth/session",200,{cookie}),csrf=session.data.csrfToken;assert.ok(csrf);
  for(const [name,path] of [["plugin","/admin/plugins/ai-itrade/plugin-settings"],["communication","/admin/plugins/ai-itrade/communication-settings"],["email","/admin/plugins/ai-itrade/plugin-settings/email"]]) {
    const before=(await r("b47_"+name+"_read",path,200,{cookie})).data;assert.ok(Number.isSafeInteger(before.version));
    const body=name==="plugin" ? {...before.settings,expectedVersion:before.version} : {settings:before.settings,expectedVersion:before.version};
    await r("b47_"+name+"_anonymous",path,401);
    await r("b47_"+name+"_csrf",path,403,{method:"PUT",cookie,body});
    await r("b47_"+name+"_origin",path,403,{method:"PUT",cookie,csrf,origin:"https://outside.invalid",body});
    const saved=(await r("b47_"+name+"_save",path,200,{method:"PUT",cookie,csrf,body})).data;
    assert.equal(saved.version,before.version+1);assert.deepEqual(saved.settings,before.settings);
    const again=(await r("b47_"+name+"_reread",path,200,{cookie})).data;assert.equal(again.version,saved.version);assert.deepEqual(again.settings,before.settings);
    await r("b47_"+name+"_stale",path,409,{method:"PUT",cookie,csrf,body});
    result.checks.push({name:name+"-save-CAS-origin-CSRF-anonymous",beforeVersion:before.version,savedVersion:saved.version,auditLog:!!saved.auditLogId,valuesPreserved:true});save();
  }
  const limited=await r("b47_limited_login","/auth/browser-login",200,{method:"POST",browser:true,body:{username:accounts.admins[2].username,password:accounts.admins[2].password}});
  await r("b47_no_config_permission","/admin/plugins/ai-itrade/plugin-settings",403,{cookie:limited.cookie});
  for(const [name,path] of [["enterprise-ledger","/admin/plugins/ai-itrade/enterprise-ledger/directory"],["marketing-ledger","/plugins/ai-itrade/admin/ledger/marketing/enterprises"],["trade-ledger","/plugins/ai-itrade/admin/ledger/trade/enterprises"],["model-operations","/plugins/ai-itrade/admin/model-operations/runs"],["ai-configuration","/admin/ai/center/configuration"],["audit-directory","/admin/plugins/ai-itrade/business-audit/trade-document/export-directory"]]) {
    const data=(await r("b47_"+name.replaceAll("-","_"),path,200,{cookie})).data;assert.ok(data && typeof data==="object");
    result.checks.push({name,path,read:true});
  }
  await h.login(0);await h.login(5);
  const base="/client/plugins/ai-itrade/operating-summary?enterpriseId="+enterpriseId+"&days=30";
  const summary=(await h.client(0,"b47_summary",base,200)).data;assert.equal(summary.enterpriseId,enterpriseId);assert.equal(summary.limit,20);assert.ok(summary.documents.loaded<=20 && summary.leads.loaded<=20);
  assert.equal(summary.documents.items.length,summary.documents.loaded);assert.equal(summary.leads.items.length,summary.leads.loaded);
  assert.ok(summary.documents.items.every(x=>["analyzed","needs-analysis","in-progress","history-not-loaded"].includes(x.state)));
  await h.anonymous("b47_summary_anonymous",base,401);await h.client(5,"b47_summary_foreign",base,403);await h.client(0,"b47_summary_scope_forgery",base+"&memberId=forged",400);
  await h.client(0,"b47_summary_invalid_days",base.replace("days=30","days=31"),400);
  const me=(await h.client(0,"b47_identity_name","/client/auth/me",200)).data;assert.equal(me.nickname,"林斌");
  result.summary={...summary};result.checks.push({name:"authorized-real-saved-analysis-and-follow-up-summary",documents:summary.documents.loaded,leads:summary.leads.loaded,checks:summary.documents.items.flatMap(x=>x.checks).length});
  result.calls.push(...h.requests);result.status="PASS";save();
  console.log(JSON.stringify({status:result.status,calls:result.calls.length,checks:result.checks.length,documents:summary.documents.loaded,leads:summary.leads.loaded,newModelRequests:0}));
}catch(error){result.status="FAIL";result.error=error.message;result.calls.push(...h.requests.filter(x=>!result.calls.includes(x)));save();throw error;}
