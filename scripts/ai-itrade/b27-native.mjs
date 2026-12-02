// Actual native Admin + Client workflow. No injected auth/state and no external/AI calls.
import assert from 'node:assert/strict';
import {writeFileSync,readFileSync} from 'node:fs';
import {browser} from './b22-browser-tools.mjs';
import {readSyntheticCredentials} from './test-seed.mjs';
import {createB9TestHttp} from './b9-test-http.mjs';
assert.deepEqual(process.argv.slice(2),['--execute']);
const ap='c5eb9461-de58-4433-8eef-503204da8b5a',cp='8732d447-a655-4cf5-9b0f-3a6863128e73',a=browser(ap),c=browser(cp);
const credentials=readSyntheticCredentials(),checks=[],pass=name=>{checks.push(name);console.log(name);};
const adminUrl='http://127.0.0.1:4775/admin/plugins/ai-itrade/communication-settings',clientUrl='http://127.0.0.1:4775/ai-itrade/communication?enterpriseId=25584760-4e63-5b97-ade6-0bfb654f1e75';
const wait=(b,page,selector)=>b.cli(['wait','--page',page,'--selector',selector,'--timeout','15000']);
const click=(b,page,role,name,selector)=>{const e=b.control(role,name,selector);return b.cli(['click','--page',page,'--element',e.ref,'--expect-url',e.url]);};
const template='感谢您的咨询。B27合成测试已收到产品需求，将核对参数、报价及交付安排后确认。';
const savedNote=template+'\n人工核对（本地合成测试）：'+new Date().toISOString();
const readyClient=()=>{c.wait('后台预设模板');wait(c,cp,'[aria-label="原始访客询盘"]');};
const loginClient=()=>{c.cli(['goto','--page',cp,'--url','http://127.0.0.1:4775/ai-itrade/login']);wait(c,cp,'input[type=email]');c.fill('邮箱地址',credentials.clients[0].email);c.fill('密码',credentials.clients[0].password);c.activate('登录');wait(c,cp,'[data-itrade-shell]');c.cli(['goto','--page',cp,'--url',clientUrl]);readyClient();};
const noAlerts=b=>assert.deepEqual(b.evaluate('[...document.querySelectorAll("[role=alert]")].filter(e=>e.getClientRects().length&&!e.matches(".ant-alert-info,.ant-alert-success")).map(e=>e.textContent).filter(Boolean)'),[]);
a.cli(['goto','--page',ap,'--url',adminUrl]);
// The original shell redirects unauthenticated SysUser to its original login.
const current=a.cli(['snapshot','--page',ap]);
if(current.url.includes('/login')) {a.fill('用户名',credentials.admins[0].username);a.fill('密码',credentials.admins[0].password);a.activate(/^登\s*录$/);a.cli(['wait','--page',ap,'--url','/admin','--timeout','15000']);a.cli(['goto','--page',ap,'--url',adminUrl]);wait(a,ap,'[aria-label="沟通配置保存状态"]');}
else {a.wait('渠道与回复设置');wait(a,ap,'[aria-label="沟通配置保存状态"]');}
a.cli(['viewport','--page',ap,'--width','1440','--height','1040']);
a.fill('中文预设回复（非模型生成）','合成编辑中');a.fill('中文预设回复（非模型生成）',template);
const h=await createB9TestHttp(),path='/admin/plugins/ai-itrade/communication-settings';
const before=(await h.admin('b27_native_competing_read',path,200)).data;
await h.admin('b27_native_competing_write',path,200,{method:'PUT',body:{settings:before.settings,expectedVersion:before.version}});
a.activate('保存沟通配置');a.wait('配置版本冲突');assert.equal(a.evaluate('document.querySelector("textarea").value'),template);
a.activate('重读并保留输入');a.wait('已重读保存值');a.activate('已核对，保留输入继续编辑');a.activate('保存沟通配置');a.wait('配置已保存。');noAlerts(a);
click(a,ap,'switch','展示WhatsApp');a.activate('保存沟通配置');a.wait('配置已保存。');
c.cli(['goto','--page',cp,'--url',clientUrl]);
if(c.evaluate('document.body.textContent.includes("请先登录")'))loginClient();
readyClient();assert.equal(c.evaluate('document.querySelector("[aria-label=沟通渠道]").textContent.includes("WhatsApp")'),false);
pass('native-real-admin-CAS-preserves-input-explicit-rebase-and-client-display-toggle-takes-effect');
click(a,ap,'switch','展示WhatsApp');a.activate('保存沟通配置');a.wait('配置已保存。');
c.cli(['reload','--page',cp]);readyClient();c.cli(['viewport','--page',cp,'--width','1440','--height','1040']);
c.select('回复模板语言','zh');c.wait(template);c.activate('采用到草稿');
if(c.evaluate('[...document.querySelectorAll("button")].some(e=>e.textContent==="确认替换当前草稿")'))c.activate('确认替换当前草稿');
assert.equal(c.evaluate('document.querySelector("textarea").value'),template);
c.fill('沟通草稿 / 跟进备注',savedNote);
c.activate('保存草稿与跟进');c.wait('跟进已保存');noAlerts(c);
c.cli(['reload','--page',cp]);readyClient();assert.equal(c.evaluate('document.querySelector("textarea").value'),savedNote);
const external=c.control('button',/Telegram/,'[aria-label="沟通渠道"]');c.cli(['focus','--page',cp,'--element',external.ref,'--expect-url',external.url]);c.cli(['keypress','--page',cp,'--key','Enter','--expect-url',external.url]);c.wait('尚未配置真实平台账号');c.activate('返回活动询盘');readyClient();
pass('native-template-adoption-original-CAS-followup-history-refresh-and-real-unconnected-channel');
c.activate(/账号：合成测试管理员/);c.activate(/退出登录/);c.wait('请先登录');loginClient();assert.equal(c.evaluate('document.querySelector("textarea").value'),savedNote);noAlerts(c);
a.cli(['reload','--page',ap]);a.wait('渠道与回复设置');wait(a,ap,'textarea');assert.equal(a.evaluate('document.querySelector("textarea").value'),template);
pass('native-client-real-logout-email-login-and-admin-refresh-recover-same-original-state');
const consoleEntries={client:c.cli(['console','--page',cp,'--limit','40']).entries??[],admin:a.cli(['console','--page',ap,'--limit','40']).entries??[]};
// Deliberate HTTP409 appears as a failed network resource, separately from UI/runtime errors.
for(const entries of Object.values(consoleEntries))assert.deepEqual(entries.filter(e=>!JSON.stringify(e).includes('409')),[]);
writeFileSync('.artifacts/itrade-test/B27-native.json',JSON.stringify({status:'PASS',at:new Date().toISOString(),sourceSha:JSON.parse(readFileSync('.artifacts/itrade-test/runtime.json')).sourceSha,checks,consoleEntries,template,savedNote,adminPage:ap,clientPage:cp,newModelRequests:0,requests:h.requests,externalMessages:'NOT_CONNECTED'},null,2),{mode:0o600});
