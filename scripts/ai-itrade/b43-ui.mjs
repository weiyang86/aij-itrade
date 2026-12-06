import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { browser } from "./b22-browser-tools.mjs";
const [page, action] = process.argv.slice(2), b = browser(page), root = ".artifacts/itrade-test/B43/";
assert.ok(["flow", "result"].includes(action));
const build = JSON.parse(readFileSync(root + "build.json", "utf8"));
const capture = (name, selector) => execFileSync(process.execPath, ["scripts/ai-itrade/b43-screens.mjs", page, name, selector], { stdio: "inherit", timeout: 60000 });
if (action === "flow") {
  b.activate(/^2 对话定方案/, '[aria-label="营销步骤"]');
  b.wait("确认方案，前往成果预览");
  const next = b.control("button", "确认方案，进入成果预览 →", '[aria-label="方案内容与版本"]');
  assert.ok(next.ref);
  b.activate("确认方案，进入成果预览 →", '[aria-label="方案内容与版本"]');
  b.wait("成果预览");
  assert.match(b.evaluate("document.querySelector('[aria-current=step]').innerText"), /^3/);
  b.activate("保存任务", '[aria-label="营销操作"]');
  b.wait("已保存，版本 14。没有新的内容修改。");
  b.activate(/^1 填写信息/, '[aria-label="营销步骤"]'); b.wait("1.2");
  b.activate("保存任务", '[aria-label="营销操作"]');
  b.wait("已保存，版本 14。没有新的内容修改。");
  b.activate(/^3 成果预览/, '[aria-label="营销步骤"]');
  assert.equal(b.evaluate("[...document.querySelectorAll('[role=status]')].some(x=>x.getClientRects().length&&x.innerText.includes('当前有未保存输入'))"), false);
  const network = b.cli(["network", "--page", page, "--limit", "500"]).entries.filter(e => e.url.includes("/api/"));
  const patches = network.filter(e => e.method === "PATCH" && /\/marketing-tasks\/[^/]+(?:\?|$)/.test(e.url));
  assert.equal(patches.length, 0);
  writeFileSync(root + "ui-flow.json", JSON.stringify({ status: "PASS", sourceDigest: build.sourceDigest, nextStepWorked: true,
    noOpSaves: 2, taskPatches: 0, network, nativeKeyboardActions: true, originalTaskRevision: 14 }, null, 2), { mode: 0o600 });
} else {
  const flow = JSON.parse(readFileSync(root + "ui-flow.json", "utf8"));
  b.cli(["reload", "--page", page]); b.wait("继续当前进度：2.4 确认方案 →");
  b.activate("继续当前进度：2.4 确认方案 →"); b.wait("任务内容未变，可沿用现有方案。");
  b.activate("确认方案，进入成果预览 →", '[aria-label="方案内容与版本"]');
  b.wait("落地页");
  const visible = b.evaluate("document.querySelector('[aria-label=\"营销成果预览\"]').innerText");
  assert.ok(!visible.includes("历史文案"));
  assert.equal(b.evaluate("[...document.querySelectorAll('button')].find(x=>x.innerText==='发布落地页')?.disabled"), false);
  capture("result", '[aria-label="营销成果预览"]');
  const network = b.cli(["network", "--page", page, "--limit", "500"]).entries.filter(e => e.url.includes("/api/"));
  assert.equal(network.some(e => e.method === "PATCH" && /\/marketing-tasks\/[^/]+(?:\?|$)/.test(e.url)), false);
  writeFileSync(root + "ui.json", JSON.stringify({ ...flow, resultVisible: true, landingPageReady: true, resultText: visible,
    newModelSubmissionsFromBrowser: 0, network }, null, 2), { mode: 0o600 });
}
console.log(JSON.stringify({ status: "PASS", action }));
