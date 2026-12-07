import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
const [mode]=process.argv.slice(2),base=".artifacts/itrade-test/B47/",read=n=>JSON.parse(readFileSync(base+n+".json","utf8")),hash=x=>createHash("sha256").update(x).digest("hex");
const build=read("build");assert.equal(build.status,"PASS");
assert.equal(hash(JSON.stringify(build.inputs.map(p=>[p,hash(readFileSync(p))]))),build.sourceDigest,"Source must match actual compiled acceptance");
const ui=read("ui"),http=read("http");assert.equal(ui.status,"PASS");assert.equal(http.status,"PASS");assert.equal(ui.sourceDigest,build.sourceDigest);assert.equal(http.newModelRequests,0);
function target(file,count){const text=readFileSync(base+file,"utf8");assert.match(text,new RegExp("(?:tests|test[s]?)\\s+"+count+"\\b"));assert.match(text,/fail\s+0\b/);assert.match(text,/skipped\s+0\b/);}
for(const image of ui.screenshots){assert.equal(image.visualReview,"PASS");assert.equal(hash(readFileSync(image.path)),image.sha256);assert.ok(image.scrollWidth<=image.width+1,image.path);}
if(mode==="A"){
 target("target-A.log",36);for(const name of ["telegram","whatsapp","wecom"])assert.ok(ui.screenshots.some(s=>s.path.includes("communication-"+name)));
 assert.ok(ui.checks.includes("three-local-channels-native-selection-and-search-empty-reset-no-external-send"));
}else if(mode==="B"){
 target("target-B-api.log",7);target("target-B-web.log",24);
 for(const name of ["b47_summary","b47_summary_anonymous","b47_summary_foreign","b47_summary_scope_forgery","b47_summary_invalid_days"])assert.ok(http.calls.some(c=>c.name===name && c.pass===true));
 assert.equal(http.summary.limit,20);assert.ok(http.summary.documents.loaded<=20);assert.ok(ui.checks.includes("real-operating-summary-visible-with-source-scope-and-original-record-links"));
}else if(mode==="C"){
 assert.ok(ui.checks.includes("three-industry-original-import-pages-and-authorized-saved-sources"));
 for(const name of ["plugin","communication","email"])assert.ok(http.checks.some(c=>c.name===name+"-save-CAS-origin-CSRF-anonymous" && c.auditLog && c.valuesPreserved));
 assert.ok(ui.screenshots.filter(x=>x.path.includes("admin-")).length>=8);
 const git=args=>execFileSync("git",args,{encoding:"utf8"}),files=[...new Set((git(["diff","--name-only","ebbe54d0adc42e586c21df6a421412682a2dfb0b"])+"\n"+git(["ls-files","--others","--exclude-standard"])).split("\n").filter(p=>/\.(?:mjs|ts|tsx)$/.test(p) && /^(apps|scripts)\//.test(p) && !p.includes("/._")))];
 assert.equal(spawnSync("pnpm",["exec","eslint",...files,"--max-warnings=0"],{stdio:"inherit",timeout:120000}).status,0);
 assert.equal(spawnSync("git",["diff","--check"],{stdio:"inherit"}).status,0);
}else if(mode==="M"){
 const preserved=read("preservation"),doc=read("document-verification");assert.equal(preserved.status,"PASS");assert.equal(preserved.newModelRequests,0);assert.equal(doc.status,"PASS");
 assert.ok(doc.pagesRenderedAndReviewed>=31);assert.ok(doc.embeddedImages>=25);assert.equal(hash(readFileSync(doc.output)),doc.sha256);assert.equal(doc.templateUntouched,true);
 assert.equal(read("types").status,"PASS");
}else assert.fail("Unknown B47 check mode");
console.log(JSON.stringify({status:"PASS",mode,sourceDigest:build.sourceDigest,newModelRequests:0}));
