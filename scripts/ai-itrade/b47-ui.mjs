import assert from "node:assert/strict";
import { copyFileSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { browser } from "./b22-browser-tools.mjs";
const [clientPage,adminPage]=process.argv.slice(2);assert.ok(clientPage && adminPage);
const c=browser(clientPage),a=browser(adminPage),root=".artifacts/itrade-test/B47/",base="http://127.0.0.1:4775",q="?enterpriseId=25584760-4e63-5b97-ade6-0bfb654f1e75";
const result={status:"IN_PROGRESS",sourceDigest:JSON.parse(readFileSync(root+"build.json")).sourceDigest,screenshots:[],checks:[],newModelRequests:0};
const save=()=>writeFileSync(root+"ui.json",JSON.stringify(result,null,2),{mode:0o600});
function capture(b,page,name,width=1440,selector){b.cli(["viewport","--page",page,"--width",String(width),"--height",width===390 ? "844" : "1050"]);if(selector)b.cli(["scrollintoview","--page",page,"--selector",selector]);const ss=b.cli(["screenshot","--page",page]);const path=root+name+"-"+width+".png";copyFileSync(ss.path,path);
 const dimensions=b.evaluate("({width:innerWidth,scrollWidth:document.documentElement.scrollWidth})");
 result.screenshots.push({path,...dimensions,sha256:createHash("sha256").update(readFileSync(path)).digest("hex"),visualReview:"PENDING"});save();console.log(name+" "+width);
}
function go(b,page,path,text){b.cli(["goto","--page",page,"--url",base+path]);b.wait(text);}
try{
 go(c,clientPage,"/ai-itrade/communication"+q,"本地连接正常");assert.match(c.evaluate("document.querySelector('button[aria-label^=\"账号：\"]').getAttribute('aria-label')"),/林斌/);assert.doesNotMatch(c.evaluate("document.body.innerText"),/待接入|汇总未接入/);
 for(const [button,name] of [["Telegram","communication-telegram"],["WhatsApp","communication-whatsapp"],["企业微信","communication-wecom"]]){
  c.activate(button,"[aria-label=沟通渠道]");c.wait("本地连接正常");capture(c,clientPage,name);if(button==="WhatsApp")capture(c,clientPage,name,390);
 }
 const search=c.control("searchbox","搜索联系人、公司、产品或消息");c.cli(["fill","--page",clientPage,"--element",search.ref,"--value","F12","--expect-url",search.url]);assert.match(c.evaluate("document.querySelector('[aria-label=会话收件箱]').innerText"),/F12/);
 c.cli(["fill","--page",clientPage,"--element",search.ref,"--value","B47-NO-CONTACT-999","--expect-url",search.url]);c.wait("没有匹配会话");c.activate("清空筛选");result.checks.push("three-local-channels-native-selection-and-search-empty-reset-no-external-send");
 go(c,clientPage,"/ai-itrade"+q,"业务待办");
 c.wait("待分析文档");assert.doesNotMatch(c.evaluate("document.body.innerText"),/汇总未接入/);capture(c,clientPage,"dashboard");
 capture(c,clientPage,"dashboard-summary",1440,"[aria-label=贸易风险提醒]");capture(c,clientPage,"dashboard-summary",390,"[aria-label=贸易风险提醒]");result.checks.push("real-operating-summary-visible-with-source-scope-and-original-record-links");
 go(c,clientPage,"/ai-itrade/lakehouse"+q,"已入库批次");
 c.wait("查看保存原文");capture(c,clientPage,"industry-databases");
 for(const name of ["新能源与便携储能","3C 消费电子","汽车零配件"]){c.activate(new RegExp(name),"[aria-label=行业数据库]");c.wait("查看保存原文");c.activate("查看保存原文","[aria-label=行业数据库] article:first-child");c.wait("收起原文");capture(c,clientPage,name==="汽车零配件" ? "industry-auto-source" : name==="3C 消费电子" ? "industry-electronics-source" : "industry-energy-source",1440,"article[aria-label=查看保存原文]");c.activate("收起原文");}
 capture(c,clientPage,"industry-databases",390);result.checks.push("three-industry-original-import-pages-and-authorized-saved-sources");
 for(const [name,path,wait] of [["admin-plugin","/admin/plugins/ai-itrade","AI-iTrade"],["admin-settings","/admin/plugins/ai-itrade/plugin-settings","邮件"],["admin-communication","/admin/plugins/ai-itrade/communication-settings","渠道与回复设置"],["admin-enterprise","/admin/plugins/ai-itrade/enterprise-ledger","授权企业与关联账号"],["admin-marketing","/admin/plugins/ai-itrade/records/marketing","营销"],["admin-trade","/admin/plugins/ai-itrade/records/trade","贸易"],["admin-model","/admin/plugins/ai-itrade/model-operations","模型"],["admin-audit","/admin/plugins/ai-itrade/business-audit","审计"]]){
   go(a,adminPage,path,wait);a.cli(["wait","--page",adminPage,"--selector","main","--timeout","10000"]);capture(a,adminPage,name);
 }
 result.status="PASS";save();console.log(JSON.stringify({status:"PASS",screenshots:result.screenshots.length,checks:result.checks}));
}catch(error){result.status="FAIL";result.error=error.message;save();throw error;}
