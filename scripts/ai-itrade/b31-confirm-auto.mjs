import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {browser} from './b22-browser-tools.mjs';
const v=JSON.parse(readFileSync('.artifacts/itrade-test/B31-release-native-question.json')),b=browser(v.page);
const done=await b.evaluate(`new Promise((resolve,reject)=>{
 const complete=()=>{const a=document.querySelector('[aria-label="企业资料统一问答"] article');return a?.querySelector('strong')?.textContent==='已完成'&&a.textContent.includes('Cedar battery warranty');};
 if(complete()){resolve(true);return;}const observer=new MutationObserver(()=>{if(complete()){clearTimeout(timer);observer.disconnect();resolve(true);}});
 const timer=setTimeout(()=>{observer.disconnect();reject(new Error('Current answer did not complete'));},40000);observer.observe(document.body,{childList:true,subtree:true,characterData:true});
})`);assert.equal(done,true);
// Inspect this task's request metadata in memory. Never export headers, cookies or body.
const network=b.cli(['exec','--page',v.page,'--command','network requests']).requests;
const submissions=network.filter(x=>x.method==='POST'&&x.url.endsWith('/enterprise-knowledge/unified/questions')&&typeof x.postData==='string'&&JSON.parse(x.postData).query===v.query);
const reads=network.filter(x=>x.method==='GET'&&x.url.includes('/enterprise-knowledge/questions/'+v.id+'?'));
assert.equal(submissions.length,1);assert.ok(reads.some(x=>x.status===200));
writeFileSync('.artifacts/itrade-test/B31-automatic-read.json',JSON.stringify({status:'PASS',questionId:v.id,query:v.query,originalSubmitCount:1,successfulReads:reads.filter(x=>x.status===200).length,
 method:'Exact current article status and query; native submission once, automatic GET reconciliation, no refresh click or second generation.'},null,2),{mode:0o600});console.log('Automatic current-answer reconciliation PASS');
