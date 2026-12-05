import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("../_components/marketing-workbench/tsconfig.json", import.meta.url)), transpileOnly: true });
const { createMarketingOutputController } = require("./marketing-output-controller.ts");
const { SideEffectFence } = require("./side-effect-fence.ts");
const request = { enterpriseId: "enterprise", taskId: "task", sourceRevision: 1, generationId: "generation", resultRevision: 1,
  language: "中文", outputMode: "landing-page", template: { heading: "Browser heading", body: "Untrusted browser body", ctaText: "Browser CTA" } };
function fixture(overrides = {}) {
  const calls = [];
  const fence = new SideEffectFence();
  fence.activate();
  const task = { id: "task", enterpriseId: "enterprise", revision: 1, draft: { outputMode: "landing-page" } };
  const detail = { generation: { id: "generation", recordId: "task", enterpriseId: "enterprise", sourceRevision: 1,
    sourceIsCurrent: true, status: "succeeded", resultRevision: 1, language: "中文", runId: "run" }, versions: [{ revision: 1, text: "Saved body", runId: "run" }] };
  const activity = { campaign: { id: "campaign", enterpriseId: "enterprise", taskId: "task", sourceTaskRevision: 1,
    generationId: "generation", resultRevision: 1, revision: 1 }, sourceText: "Saved body", template: { body: "Saved body" } };
  const publication = { id: "publication", enterpriseId: "enterprise", campaignId: "campaign", campaignRevision: 1, taskId: "task",
    sourceTaskRevision: 1, generationId: "generation", resultRevision: 1, publicSlug: "p".repeat(32), status: "published" };
  const controller = createMarketingOutputController({ enterpriseId: "enterprise", canPublish: true, fence,
    tasks: { detail: async () => task }, generations: { detail: async () => detail },
    campaigns: { ensureForGeneration: async body => { calls.push(["ensure", body]); return activity; } },
    publications: { list: async (_enterpriseId, page) => ({ items: [], total: 0, page, pageSize: 20 }),
      publishDirect: async body => { calls.push(["publish", body]); return publication; } },
    readPublic: async slug => { calls.push(["public", slug]); return { publicationId: "publication" }; },
    onOpenCampaign: campaignId => calls.push(["open", campaignId]), ...overrides });
  return { controller, calls, fence, task, detail, activity, publication };
}
test("explicit preview publication re-reads saved source and original activity, then verifies the public link", async () => {
  const current = fixture();
  await current.controller.publish(request);
  assert.deepEqual(current.calls.map(call => call[0]), ["ensure", "publish", "public"]);
  const body = current.calls.find(call => call[0] === "publish")[1];
  assert.equal(body.expectedRevision, 1);
  assert.equal("template" in body, false);
  assert.equal("reviewId" in body, false);
  assert.equal(current.controller.getSnapshot().publication.publicUrl, "/ai-itrade/public/campaigns/" + "p".repeat(32));
});
test("source drift and missing publish authority do not materialize or publish an activity", async () => {
  const current = fixture();
  current.task.revision = 2;
  await current.controller.publish(request);
  assert.deepEqual(current.calls, []);
  assert.match(current.controller.getSnapshot().error, /版本已变化/);
  const denied = fixture({ canPublish: false });
  await denied.controller.publish(request);
  assert.deepEqual(denied.calls, []);
});
test("edited activity is opened for its real preview without overwriting it or silently publishing", async () => {
  const current = fixture();
  current.activity.campaign.revision = 2;
  await current.controller.publish(request);
  assert.deepEqual(current.calls.map(call => call[0]), ["ensure", "open"]);
  assert.equal(current.controller.getSnapshot().publication, undefined);
});
test("unconfirmed direct publication retries the same request key", async () => {
  const bodies = [];
  const current = fixture({ publications: { list: async () => ({ items: [], total: 0, page: 1, pageSize: 20 }),
    publishDirect: async body => { bodies.push(body); if (bodies.length === 1) throw new Error("Uncertain transport"); return current.publication; } } });
  await current.controller.publish(request);
  await current.controller.publish(request);
  assert.equal(bodies.length, 2);
  assert.deepEqual(bodies[1], bodies[0]);
  assert.equal(current.controller.getSnapshot().publication.status, "published");
});
test("withdrawn original publication never creates another publication or exposes an active link", async () => {
  const current = fixture({ publications: { list: async () => ({ items: [{ ...current.publication, status: "withdrawn" }], total: 1, page: 1, pageSize: 20 }),
    publishDirect: async () => { throw new Error("Must not republish withdrawn version"); } } });
  await current.controller.publish(request);
  assert.equal(current.controller.getSnapshot().publication.status, "withdrawn");
  assert.equal(current.controller.getSnapshot().publication.publicUrl, undefined);
  assert.deepEqual(current.calls.map(call => call[0]), ["ensure"]);
});
test("session invalidation before activity materialization discards the late saved-source result", async () => {
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const current = fixture({ tasks: { detail: () => pending } });
  const operation = current.controller.publish(request);
  current.fence.invalidate();
  release(current.task);
  await operation;
  assert.deepEqual(current.calls, []);
  assert.equal(current.controller.getSnapshot().publication, undefined);
  assert.equal(current.controller.getSnapshot().pending, false);
});
test("a private publication is not exposed until the original anonymous owner confirms current eligibility", async () => {
  const current = fixture({ readPublic: async () => { throw Object.assign(new Error("Publisher no longer eligible"), { status: 404 }); } });
  await current.controller.publish(request);
  assert.equal(current.controller.getSnapshot().publication, undefined);
  assert.match(current.controller.getSnapshot().error, /公开页面不可用/);
});
test("reopening results restores only verified original public links without creating or publishing", async () => {
  const current = fixture({ publications: { list: async () => ({ items: [current.publication], total: 1, page: 1, pageSize: 20 }) } });
  await current.controller.refreshPublications();
  assert.equal(current.controller.getSnapshot().publications[0].publicUrl, "/ai-itrade/public/campaigns/" + "p".repeat(32));
  assert.deepEqual(current.calls.map(call => call[0]), ["public"]);
});
test("reopening results omits historical links whose original public eligibility was revoked", async () => {
  const current = fixture({ publications: { list: async () => ({ items: [current.publication], total: 1, page: 1, pageSize: 20 }) },
    readPublic: async () => { throw Object.assign(new Error("Withdrawn actor permission"), { status: 404 }); } });
  await current.controller.refreshPublications();
  assert.deepEqual(current.controller.getSnapshot().publications, []);
  assert.deepEqual(current.calls, []);
});
