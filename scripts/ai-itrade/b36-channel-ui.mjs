import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { browser } from "./b22-browser-tools.mjs";
const [page] = process.argv.slice(2), b = browser(page), root = ".artifacts/itrade-test/B36/";
const state = JSON.parse(readFileSync(root + "live-state.json", "utf8")), snapshot = state.marketing.exported;
const receipt = { status: "REVIEW_PENDING", sourceDigest: state.sourceDigest, newModelRequests: 0, channels: [], clipboard: "Authorized write intent captured; operating-system clipboard not read or changed" };
if (!b.evaluate("!!document.querySelector('[role=dialog]')")) b.activate(/^微信朋友圈/);
// Exercise the real host sink and export request without replacing the user's system clipboard.
b.evaluate("window.__b36Clipboard=[];window.__b36ClipboardDescriptor=Object.getOwnPropertyDescriptor(navigator,'clipboard');Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.__b36Clipboard.push(text)}}});true");
try {
  for (const [channel, label] of [["wechat", "微信朋友圈"], ["x", "X"], ["youtube", "YouTube"], ["bilibili", "Bilibili"]]) {
    b.activate(label, "[role=dialog]");
    b.wait("任务版本 1 · 文案版本 1");
    const original = b.evaluate("document.querySelector('[role=dialog] details')?.textContent");
    assert.ok(original.includes(snapshot.version.text));
    assert.equal(b.evaluate("[...document.querySelectorAll('[role=dialog] img')].every(img=>img.complete&&img.naturalWidth>0)"), true);
    const titleBounds = b.evaluate("(()=>{const image=document.querySelector('[role=dialog] img');const svg=new DOMParser().parseFromString(decodeURIComponent(image.src.split(',').slice(1).join(',')),'image/svg+xml').documentElement;svg.style.cssText='position:fixed;left:-10000px;top:0;visibility:hidden';document.body.append(svg);try{const box=svg.querySelector('text[fill=\"#fff\"]').getBBox();return{x:box.x,right:box.x+box.width,width:svg.viewBox.baseVal.width}}finally{svg.remove()}})()");
    assert.ok(titleBounds.x >= 70 && titleBounds.right <= titleBounds.width - 70, "Saved Chinese title must fit the actual SVG canvas");
    b.activate("复制渠道文案", "[role=dialog]"); b.wait("已复制已保存结果版本 1");
    const downloads = [b.activate("下载渠道文案", "[role=dialog]"), b.activate(channel === "wechat" ? "下载 SVG 海报" : "下载 SVG 封面", "[role=dialog]")];
    const copied = b.evaluate("window.__b36Clipboard.at(-1)");
    assert.ok(copied.includes("行动号召"));
    execFileSync(process.execPath, ["scripts/ai-itrade/b36-screens.mjs", page, "channel-" + channel, "[role=dialog]"], { stdio: "inherit", timeout: 60000 });
    receipt.channels.push({ channel, savedSourceRevision: 1, savedResultRevision: 1, actualOriginalTextConfirmed: true, titleBounds, downloads, copiedLength: copied.length });
  }
  const network = b.cli(["network", "--page", page, "--limit", "150"]).entries.filter(item => item.url.includes("/api/"));
  assert.equal(network.some(item => !["GET", "OPTIONS"].includes(item.method)), false, "Opening, switching and authorized export must be read-only");
  assert.ok(network.filter(item => /\/versions\/1\/export/.test(item.url) && item.status === 200).length >= 12);
  receipt.network = network;
  b.cli(["keypress", "--page", page, "--key", "Escape"]);
  await b.evaluate("new Promise((resolve,reject)=>{const end=Date.now()+3000;const check=()=>{if(document.activeElement?.matches('button[aria-haspopup=dialog]')&&!document.querySelector('[role=dialog]')?.getClientRects().length)return resolve(true);if(Date.now()>end)return reject(new Error('Modal focus did not return'));setTimeout(check,30)};check()})");
  assert.equal(b.evaluate("document.querySelector('[role=dialog]')===null || !document.querySelector('[role=dialog]').getClientRects().length"), true);
  receipt.focusReturned = b.evaluate("document.activeElement?.innerText").includes("微信朋友圈");
  assert.equal(receipt.focusReturned, true);
  receipt.status = "PASS";
} finally {
  b.evaluate("if(window.__b36ClipboardDescriptor)Object.defineProperty(navigator,'clipboard',window.__b36ClipboardDescriptor);else delete navigator.clipboard;delete window.__b36Clipboard;delete window.__b36ClipboardDescriptor;true");
  writeFileSync(root + "channel-ui.json", JSON.stringify(receipt, null, 2) + "\n", { mode: 0o600 });
}
console.log(JSON.stringify({ status: receipt.status, channels: receipt.channels.length, newModelRequests: 0 }));
