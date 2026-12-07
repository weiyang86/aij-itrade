import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { root, loadTestState } from "./test-config.mjs";
import { withTestDatabase } from "./test-database.mjs";
import { assertPortAvailable } from "../port-availability.mjs";
assert.deepEqual(process.argv.slice(2),["--execute"]);
await withTestDatabase(async()=>{});await assertPortAvailable(4775);await assertPortAvailable(4776);
const baseline="ebbe54d0adc42e586c21df6a421412682a2dfb0b",hash=bytes=>createHash("sha256").update(bytes).digest("hex");
const git=args=>execFileSync("git",args,{encoding:"utf8"});
const inputs=[...new Set((git(["diff","--name-only",baseline])+"\n"+git(["ls-files","--others","--exclude-standard"])).split("\n").filter(p=>p.startsWith("apps/") && /\.(tsx?|css|json)$/.test(p) && !p.includes("/._")))].sort();
const digest=()=>hash(JSON.stringify(inputs.map(p=>[p,hash(readFileSync(p))]))),sourceDigest=digest();
const {values}=loadTestState();assert.ok(new URL(values.WEB_URL).hostname==="127.0.0.1");
const originals=["apps/web/tsconfig.json","apps/web/next-env.d.ts"].map(p=>[p,readFileSync(p)]),webDistDir=".next-b47-acceptance";
const startedAt=new Date().toISOString();let api,web;
try {
  api=spawnSync(process.execPath,["scripts/run-app.mjs","api","build"],{cwd:root,env:{...process.env,...values},stdio:"inherit",timeout:600000});
  assert.equal(api.status,0,"B47 API production build");
  web=spawnSync(process.execPath,["scripts/run-app.mjs","web","build"],{cwd:root,env:{...process.env,...values,AIJ_NEXT_DIST_DIR:webDistDir,NEXT_PUBLIC_ITRADE_LOCAL_CHANNELS:"true"},stdio:"inherit",timeout:600000});
} finally {for(const [p,bytes] of originals)writeFileSync(p,bytes);}
assert.equal(digest(),sourceDigest,"Frozen application inputs");
mkdirSync(".artifacts/itrade-test/B47",{recursive:true});
const result={status:api.status===0 && web?.status===0 ? "PASS" : "FAIL",inputs,sourceDigest,api:api.status,web:web?.status,webDistDir,localChannelsOptIn:true,apiArtifact:hash(readFileSync("apps/api/dist/main.js")),startedAt,finishedAt:new Date().toISOString(),newModelRequests:0};
writeFileSync(".artifacts/itrade-test/B47/build.json",JSON.stringify(result,null,2),{mode:0o600});
console.log(JSON.stringify({status:result.status,inputs:inputs.length,sourceDigest,webDistDir}));if(result.status!=="PASS")process.exitCode=1;
