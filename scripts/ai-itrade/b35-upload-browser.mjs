import assert from "node:assert/strict";
import { resolve } from "node:path";
import { readFileSync, writeFileSync } from "node:fs";
import { browser } from "./b22-browser-tools.mjs";
import { syntheticTradeTextPdf } from "./b35-pdf-fixture.mjs";

const [page] = process.argv.slice(2);
assert.match(page, /^[a-f0-9-]{36}$/);
const view = browser(page);
const file = resolve(".artifacts/itrade-test/B35/B35-upload-progress-synthetic.pdf");
const pdf = syntheticTradeTextPdf(["SYNTHETIC UPLOAD PROGRESS ACCEPTANCE - NO CUSTOMER DATA", "No model request is required for this upload check."]);
writeFileSync(file, Buffer.concat([pdf, Buffer.alloc(4 * 1024 * 1024, 32)]), { mode: 0o600 });
view.evaluate(`(()=>{
  if(window.__b35Upload) throw new Error('Upload probe already installed');
  const probe=window.__b35Upload={events:[],ui:[]};
  const original=XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send=function(body){
    if(body instanceof FormData){
      this.upload.addEventListener('progress',event=>probe.events.push({loaded:event.loaded,total:event.total,lengthComputable:event.lengthComputable,trusted:event.isTrusted}));
    }
    return original.call(this,body);
  };
  const observer=new MutationObserver(()=>{
    const node=document.querySelector('[aria-label="文件上传进度"]');
    if(node){const text=node.innerText; if(probe.ui.at(-1)!==text) probe.ui.push(text);}
  });
  observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true});
  return true;
})()`);
const before = view.cli(["snapshot", "--page", page, "--interactive"]);
view.cli(["upload", "--page", page, "--selector", "input[type=file]", "--files", file, "--expect-url", before.url]);
view.wait("文件已上传但未关联");
const observed = view.evaluate("({...window.__b35Upload,url:location.href,body:document.body.innerText})");
assert.ok(observed.events.length > 0);
assert.ok(observed.events.every(event => event.trusted && event.loaded > 0 && event.total > 0 && event.loaded <= event.total));
assert.ok(observed.events.some(event => event.lengthComputable && event.loaded === event.total));
assert.ok(observed.ui.some(text => text.includes("0%")), "Real initial upload UI");
assert.ok(observed.body.includes("B35-upload-progress-synthetic.pdf"));
const build = JSON.parse(readFileSync(".artifacts/itrade-test/B35/build.json", "utf8"));
writeFileSync(".artifacts/itrade-test/B35/upload-browser.json", JSON.stringify({ status: "PASS", sourceDigest: build.sourceDigest,
  database: "127.0.0.1:55440/ai_itrade_test", customerFilesUsed: false, newModelRequests: 0, fileBytes: pdf.length + 4 * 1024 * 1024,
  events: observed.events, actualUi: observed.ui, url: observed.url,
  note: "Trusted native XHR byte events and observed DOM only. Local transfer can complete in a single 100% event; no timer or synthetic progress events." }, null, 2) + "\n", { mode: 0o600 });
console.log(JSON.stringify({ status: "PASS", nativeEvents: observed.events, actualUi: observed.ui, newModelRequests: 0 }));
