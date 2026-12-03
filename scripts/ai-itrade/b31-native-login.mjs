import assert from 'node:assert/strict';
import {browser} from './b22-browser-tools.mjs';
import {readSyntheticCredentials} from './test-seed.mjs';
const [page,kind]=process.argv.slice(2);assert.match(page,/^[a-f0-9-]{36}$/);assert.ok(['author','reviewer','admin'].includes(kind));
const b=browser(page),base='http://127.0.0.1:4775',credentials=readSyntheticCredentials();
if(kind==='admin'){
 b.cli(['goto','--page',page,'--url',base+'/login']);b.cli(['wait','--page',page,'--selector','input[type=password]','--timeout','15000']);
 b.fill('用户名',credentials.admins[0].username);b.fill('密码',credentials.admins[0].password);const submit=b.control('button',/^登\s*录$/);b.cli(['click','--page',page,'--element',submit.ref,'--expect-url',submit.url]);
 b.cli(['wait','--page',page,'--url','/admin','--timeout','30000']);
 b.cli(['goto','--page',page,'--url',base+'/admin/plugins/ai-itrade/plugin-settings']);b.wait('贸易资讯 · 来源与定时更新');
}else{
 b.cli(['goto','--page',page,'--url',base+'/ai-itrade/rag']);b.wait('RAG 知识检索');b.activate(/^账号：/);b.activate('切换账号 / 退出登录');
 b.cli(['goto','--page',page,'--url',base+'/ai-itrade/login']);b.cli(['wait','--page',page,'--selector','input[type=password]','--timeout','15000']);
 const account=credentials.clients[kind==='author'?0:1];b.fill('邮箱地址',account.email);b.fill('密码',account.password);const submit=b.control('button',/^登\s*录$/);b.cli(['click','--page',page,'--element',submit.ref,'--expect-url',submit.url]);b.cli(['wait','--page',page,'--selector','nav[aria-label="业务导航"]','--timeout','30000']);
}
console.log(JSON.stringify({status:'PASS',kind,method:'Real original form and session; secrets supplied only through stdin.'}));
