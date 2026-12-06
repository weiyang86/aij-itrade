import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
const require = createRequire(import.meta.url);
require("ts-node").register({ project: "apps/web/tsconfig.json", transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
const { createAnalysisDecisionsApi } = require("./analysis-decisions-api.ts");
const { SideEffectFence } = require("./side-effect-fence.ts");
const mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const word = (name = "analysis-decision-report-A.docx", type = mime) => new Response(new Uint8Array([80, 75, 3, 4, 1]), {
  status: 200, headers: { "content-type": type, "content-length": "5", "content-disposition": `attachment; filename="${name}"` } });
async function fixture(operation) {
  const originalFetch = globalThis.fetch, originalUrl = process.env.NEXT_PUBLIC_API_URL;
  process.env.NEXT_PUBLIC_API_URL = "http://127.0.0.1:1/api";
  const fence = new SideEffectFence(); fence.activate(); let denied = 0;
  try { await operation({ api: createAnalysisDecisionsApi(fence, () => denied++), fence, denied: () => denied,
    fetch: fn => { globalThis.fetch = fn; } }); }
  finally { globalThis.fetch = originalFetch; if (originalUrl === undefined) delete process.env.NEXT_PUBLIC_API_URL; else process.env.NEXT_PUBLIC_API_URL = originalUrl; }
}
test("B44 original SDK binary is delivered once through the same original identity fence", () => fixture(async f => {
  let input; f.fetch(async (url, options) => { input = { url, options }; return word(); });
  const file = await f.api.word("enterprise-A", "report-A");
  assert.match(String(input.url), /analysis-decisions\/report-A\/word\?enterpriseId=enterprise-A$/);
  let delivered = 0; f.fence.deliver(file, value => { assert.equal(value, file); delivered++; });
  assert.equal(delivered, 1); assert.throws(() => f.fence.deliver(file, () => delivered++));
}));
test("B44 wrong report attachment and MIME cannot reach the original Blob sink", () => fixture(async f => {
  for (const response of [word("analysis-decision-other.docx"), word(undefined, "text/html")]) {
    f.fetch(async () => response); await assert.rejects(() => f.api.word("enterprise-A", "report-A"));
  }
}));
test("B44 late binary or old denial cannot invalidate a new session or receive a download receipt", () => fixture(async f => {
  let release; f.fetch(() => new Promise(resolve => { release = resolve; }));
  const pending = f.api.word("enterprise-A", "report-A"); f.fence.invalidate(); f.fence.activate(); release(word());
  await assert.rejects(() => pending); assert.equal(f.denied(), 0);
  let deny; f.fetch(() => new Promise(resolve => { deny = resolve; }));
  const old = f.api.detail("enterprise-A", "report-A"); f.fence.invalidate(); f.fence.activate();
  deny(new Response(JSON.stringify({ success: false, data: null, message: "ACCESS_DENIED", error: { code: "ACCESS_DENIED" } }), {
    status: 403, headers: { "content-type": "application/json" } }));
  await assert.rejects(() => old); assert.equal(f.denied(), 0);
}));
test("B44 current real SDK denial invalidates the current fence and calls its original host revalidation", () => fixture(async f => {
  f.fetch(async () => new Response(JSON.stringify({ success: false, data: null, message: "ACCESS_DENIED", error: { code: "ACCESS_DENIED" } }), {
    status: 403, headers: { "content-type": "application/json" } }));
  await assert.rejects(() => f.api.detail("enterprise-A", "report-A")); assert.equal(f.denied(), 1);
}));
