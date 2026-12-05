import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { browser } from "./b22-browser-tools.mjs";
const [page] = process.argv.slice(2), b = browser(page), root = ".artifacts/itrade-test/B37/";
const http = JSON.parse(readFileSync(root + "http.json", "utf8"));
const capture = part => execFileSync(process.execPath, ["scripts/ai-itrade/b37-screens.mjs", page, part, '[aria-label="文件上传进度"]'], { stdio: "inherit", timeout: 60000 });
b.wait("准备上传 · 请选择文件"); capture("upload-ready");
b.evaluate(`(()=>{window.__b37Upload={events:[],states:[]};const read=()=>{const x=document.querySelector('[aria-label="文件上传进度"]');if(x)window.__b37Upload.states.push({phase:x.dataset.phase,text:x.innerText,value:x.querySelector('progress')?.getAttribute('value')})};read();window.__b37Observer=new MutationObserver(read);window.__b37Observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true});window.__b37Open=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(...args){if(String(args[1]).endsWith('/api/client/files'))this.upload.addEventListener('progress',e=>window.__b37Upload.events.push({loaded:e.loaded,total:e.total,computable:e.lengthComputable,trusted:e.isTrusted}));return window.__b37Open.apply(this,args)};return true})()`);
try {
  b.cli(["upload", "--page", page, "--selector", 'input[type="file"]', "--files", resolve(http.filePath)]);
  b.wait("上传已确认 · 待关联当前企业");
  const uploaded = b.evaluate("document.querySelector('[aria-label=文件上传进度]').innerText");
  assert.match(uploaded, /100%/); assert.match(uploaded, /待关联/);
  capture("upload-confirmed");
  b.activate("提取并保存 PDF 原文，继续识别", '[class*="stageHeading"]');
  b.wait("原文已提取并保存");
  b.activate("1 导入资料 选择文档或粘贴文本");
  b.wait("上传已确认 · 已关联，已有来源文本");
  capture("upload-source-saved");
  const source = b.evaluate("[...document.querySelectorAll('details')].find(x=>x.querySelector('summary')?.innerText==='文档技术追溯')?.textContent");
  const ids = source.match(/[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}/g);
  assert.equal(ids.length, 2);
  const observations = b.evaluate("window.__b37Upload");
  assert.ok(observations.events.length && observations.events.every(event => event.trusted));
  assert.ok(observations.events.some(event => event.computable && event.loaded === event.total));
  assert.ok(observations.states.some(state => state.phase === "uploaded" && state.text.includes("待关联")));
  const network = b.cli(["network", "--page", page, "--limit", "200"]).entries.filter(item => item.url.includes("/api/"));
  assert.equal(network.filter(item => item.url.endsWith("/client/files") && item.method === "POST").length, 1);
  assert.equal(network.some(item => /recognitions|analyses|ai\/runs/.test(item.url) && !["GET", "OPTIONS"].includes(item.method)), false);
  assert.equal(network.filter(item => item.method === "POST" && item.url.includes("trade-pdf-imports")).length, 2);
  writeFileSync(root + "ui-upload.json", JSON.stringify({ status: "PASS", sourceDigest: http.sourceDigest, database: http.database,
    newModelRequests: 0, customerFilesUsedForAcceptance: false, recordId: ids[0], fileAssetId: ids[1], observations, network,
    readyZero: true, actualBrowserByteEvents: true, uploadedPercentRetained: true, explicitExtractionAndSavedSource: true,
    partialPercentEvidence: "Synthetic 37% state regression; real loopback upload may jump from zero directly to100" }, null, 2), { mode: 0o600 });
} finally {
  b.evaluate("XMLHttpRequest.prototype.open=window.__b37Open;window.__b37Observer.disconnect();delete window.__b37Open;delete window.__b37Observer;delete window.__b37Upload;true");
}
console.log(JSON.stringify({ status: "PASS", newModelRequests: 0 }));
