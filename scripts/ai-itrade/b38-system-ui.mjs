import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { browser } from "./b22-browser-tools.mjs";
import { adminApi } from "./b8-model-configuration.mjs";
const [page] = process.argv.slice(2), root = ".artifacts/itrade-test/B38/", b = browser(page);
const http = JSON.parse(readFileSync(root + "http.json", "utf8"));
const capture = (part, selector = '[aria-label="系统记录优先问答"] [aria-live="polite"] > div:last-child') =>
  execFileSync(process.execPath, ["scripts/ai-itrade/b38-screens.mjs", page, part, selector], { stdio: "inherit", timeout: 60000 });
b.wait("先查真实记录，再回答你的问题");
if (b.evaluate("[...document.querySelectorAll('button')].some(x=>x.innerText==='继续当前企业')")) b.activate("继续当前企业");
b.fill("向当前企业提问", "查找 B38-系统记录检索验收.pdf"); b.activate("发送问题");
b.wait("在当前有权读取的系统范围内找到记录");
const system = b.evaluate("document.querySelector('[aria-label=系统记录优先问答]').innerText");
assert.match(system, /真实文件名/); assert.match(system, /上传时间/); assert.match(system, /资料保存时间/); assert.match(system, /B38-系统记录检索验收.pdf/);
capture("rag-real-file");
b.activate("新问题"); b.fill("向当前企业提问", "我保存的贸易文档B38ZQK7F593C9A"); b.activate("发送问题");
b.wait("没有找到你的匹配保存或操作记录");
assert.equal(b.evaluate("document.querySelectorAll('[aria-label=一般知识补充]').length"), 0);
capture("rag-no-personal-record");
const admin = await adminApi(), actual = (await admin("/admin/ai/center/configuration")).runtimeLimits;
assert.equal(actual.requestLimit, 68); assert.equal(actual.usedRequests, 68);
b.activate("新问题"); b.fill("向当前企业提问", "请解释B38ZQK7F593C9A"); b.activate("发送问题");
b.wait("累计调用次数已用尽");
const general = b.evaluate("document.querySelector('[aria-label=一般知识补充]').innerText");
assert.match(general, /一般知识，非本系统记录/);
capture("rag-general-limit", '[aria-label="一般知识补充"]');
const network = b.cli(["network", "--page", page, "--limit", "180"]).entries.filter(x => x.url.includes("/api/"));
const writes = network.filter(x => !["GET", "OPTIONS"].includes(x.method));
assert.equal(writes.length, 3); assert.ok(writes.every(x => x.url.endsWith("/system-knowledge/queries") && x.status === 201));
writeFileSync(root + "ui-system.json", JSON.stringify({ status: "PASS", sourceDigest: http.sourceDigest, database: http.database,
  newModelRequests: 0, customerFilesUsedForAcceptance: false, actualFileMetadata: true, naturalMissingRecord: true,
  generalClearlySeparated: true, actualQuotaRefusal: true, network }, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ status: "PASS", queries: writes.length, newModelRequests: 0 }));
