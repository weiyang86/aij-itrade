import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";
const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("../_components/marketing-workbench/tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node" } });
const { SideEffectFence } = require("./side-effect-fence.ts");
const { deliverMarketingChannelCopy } = require("../_components/marketing-workbench/marketing-generation-api.ts");
const { marketingOutputFile } = require("../_components/marketing-output/render.ts");
const request = { kind: "channel", channel: "x", representation: "text", action: "copy" };
function fixture() {
  const fence = new SideEffectFence(); fence.activate();
  const generation = { id: "g", recordId: "t", enterpriseId: "e", sourceRevision: 1, sourceIsCurrent: true, status: "succeeded", resultRevision: 1, runId: "r", language: "中文" };
  const snapshot = { format: "ai-itrade-marketing-result/v1", generation, source: { revision: 1, draft: { enterpriseId: "e", product: "合成产品" } },
    version: { revision: 1, text: "保存文案😀".repeat(60) + "完整末尾", runId: "r" } };
  return { fence, snapshot: fence.issue(snapshot, fence.begin()) };
}
test("clipboard requires the current original one-use export and preserves all channel text", async () => {
  const { fence, snapshot } = fixture(), copied = [];
  await deliverMarketingChannelCopy(fence, snapshot, request, async text => { copied.push(text); });
  assert.deepEqual(copied, [marketingOutputFile(snapshot, { ...request, action: "download" }).body]);
  assert.match(copied[0], /完整末尾/);
  assert.throws(() => deliverMarketingChannelCopy(fence, snapshot, request, async text => { copied.push(text); }));
  assert.equal(copied.length, 1);
  const other = fixture(); other.fence.invalidate();
  assert.throws(() => deliverMarketingChannelCopy(other.fence, other.snapshot, request, async () => assert.fail("Stale clipboard")));
});
test("clipboard refusal is safe and an identity change prevents late success acknowledgement", async () => {
  const denied = fixture();
  await assert.rejects(deliverMarketingChannelCopy(denied.fence, denied.snapshot, request, () => { throw new Error("private browser detail"); }),
    error => error.code === "UI_CLIPBOARD_UNAVAILABLE" && !error.message.includes("private"));
  const current = fixture(); let resolve;
  const done = deliverMarketingChannelCopy(current.fence, current.snapshot, request, () => new Promise(r => { resolve = r; }));
  current.fence.invalidate(); current.fence.activate(); resolve();
  await assert.rejects(done, error => error.code === "UI_RESPONSE_STALE");
  const invalid = fixture();
  assert.throws(() => deliverMarketingChannelCopy(invalid.fence, invalid.snapshot, { ...request, representation: "poster" }, async () => assert.fail("Image clipboard")));
});
