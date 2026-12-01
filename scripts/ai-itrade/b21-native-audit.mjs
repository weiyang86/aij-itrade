// Root-only original SysUser form and real guarded CSV download, with one planned native relogin.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync,writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root,directory } from './test-config.mjs';
import { readCsv } from './b21-contract-tools/audit.mjs';
assert.deepEqual(process.argv.slice(2),['--execute']);
const page='0b1b52e5-f507-471b-9454-9bad052480a2';
const actor=JSON.parse(readFileSync(resolve(directory,'B16-actors.json'),'utf8')).admins.nativeTarget;
const enterpriseId='25584760-4e63-5b97-ade6-0bfb654f1e75';
const url='http://127.0.0.1:4775/admin/plugins/ai-itrade/business-audit?'+new URLSearchParams({enterpriseId,kind:'marketing-campaign',correlationId:'b16_4e3d2c8dc67744d2aa2ae135bbba2291_withdraw_original',from:'2026-11-24T00:00:00.000Z',to:'2026-12-02T00:00:00.000Z'});
const cli=(args,input)=>{const r=JSON.parse(execFileSync('orca',[...args,'--json'],{encoding:'utf8',input,timeout:45000,maxBuffer:4e6,stdio:['pipe','pipe','pipe']}));assert.equal(r.ok,true,r.error?.code);return r.result;};
const evaluate=expression=>{let r=cli(['eval','--page',page,'--expression',expression]).result;if(typeof r==='string')r=JSON.parse(r);return r;};
function control(role,name){const s=cli(['snapshot','--page',page,'--interactive']);const used=new Set([...s.snapshot.matchAll(/ref=(e[0-9]+)/g)].map(m=>m[1]));const rows=Object.entries(s.refs).filter(([id,v])=>used.has(id)&&v.role===role&&v.name===name);assert.equal(rows.length,1,name);return {url:s.url,ref:'@'+rows[0][0]};}
function activate(name){const c=control('button',name);cli(['focus','--page',page,'--element',c.ref,'--expect-url',c.url]);return cli(['keypress','--page',page,'--key','Enter','--expect-url',c.url]);}
function login(){
  for(const [name,value]of [['用户名',actor.username],['密码',actor.password]]){const c=control('textbox',name);cli(['fill','--page',page,'--element',c.ref,'--value-stdin','--expect-url',c.url],value);}
  activate('登 录');cli(['wait','--page',page,'--text','企业业务审计','--timeout','15000']);
}
let stage='original-admin-login';const checks=[];
try{
  let current=cli(['snapshot','--page',page,'--interactive']);if(current.url.includes('/login'))login();
  cli(['goto','--page',page,'--url',url]);cli(['wait','--page',page,'--text','共 1 条','--timeout','15000']);
  stage='real-export';
  evaluate('(()=>{const c=URL.createObjectURL.bind(URL);URL.createObjectURL=b=>{if(b instanceof Blob)window.__b21CsvDownload=b.text();return c(b);};return {observingActualBlob:true};})()');
  activate('导出脱敏 CSV');cli(['wait','--page',page,'--text','已按当前筛选下载 1 条','--timeout','15000']);
  const download=evaluate('(async()=>({csv:window.__b21CsvDownload?await window.__b21CsvDownload:null}))()');
  assert.deepEqual(readCsv(download.csv)[0],['id','createdAt','module','action','status','actorId','resourceId','correlationId']);
  assert.equal(download.csv.split('\r\n').length,3);assert.ok(!download.csv.includes('requestSummary'));
  checks.push({status:'PASS',name:'native-designated-SysUser-exact-CID-one-row-CSV-download',columns:8});
  stage='refresh';cli(['reload','--page',page]);cli(['wait','--page',page,'--text','共 1 条','--timeout','15000']);
  stage='native-relogin';activate('退出登录');cli(['wait','--page',page,'--text','欢迎回来','--timeout','15000']);login();
  cli(['goto','--page',page,'--url',url]);cli(['wait','--page',page,'--text','共 1 条','--timeout','15000']);
  activate('导出脱敏 CSV');cli(['wait','--page',page,'--text','已按当前筛选下载 1 条','--timeout','15000']);
  checks.push({status:'PASS',name:'native-refresh-and-real-SysUser-relogin-current-authorization-download'});
  const result={status:'PASS',page,url,checks,newModelRequests:0,finalSameHeadScreenshots:'REQUIRED_SEPARATELY'};
  writeFileSync(resolve(root,'.artifacts/itrade-test/B21-native-audit.json'),JSON.stringify(result,null,2),{mode:0o600});console.log(JSON.stringify({status:'PASS',page,checks}));
}catch(e){console.error(JSON.stringify({status:'FAIL',stage,reason:String(e.message).slice(0,300),checks}));process.exitCode=1;}
