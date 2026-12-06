import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { renderWithHooks } from "../business-overview/test-render.mjs";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx", experimentalDecorators: true, emitDecoratorMetadata: true } });
require("reflect-metadata");
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { BusinessReviewCenter, BusinessReviewView } = require("./panel.tsx");
const { createBusinessReviewController } = require("./state.ts");
const { createBusinessReviewApi } = require("./api.ts");
const model = require("./model.ts");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");
// Execute the production serializers and DTO validators. These are unit producer samples, not HTTP/DB authorization evidence.
const server = "../../../../../api/src/plugins/ai-itrade/";
const { CampaignReviewService, campaignTemplateHash } = require(`${server}campaign-review/campaign-review.service.ts`);
const { DecideCampaignReviewDto, campaignReviewInput } = require(`${server}campaign-review/campaign-review.dto.ts`);
const { KnowledgeSharingService } = require(`${server}knowledge-sharing/knowledge-sharing.service.ts`);
const { DecideSharingDto, sharingInput } = require(`${server}knowledge-sharing/knowledge-sharing.dto.ts`);

const time = "2026-11-30T12:00:00.000Z", enterpriseId = "enterprise-A", memberId = "reviewer-A";
const identity = { projectId: "project-A", memberId, sessionKey: "opaque-session-A" };
const requestId = "8ff7a380-bca8-4e09-88a8-ef760ae8c774";
const content = "准确保存的 v1 原文。<script>alert('untrusted')</script>";
const sha = text => createHash("sha256").update(text).digest("hex");
const template = { heading: "不可变活动 <img onerror=alert(1)>", body: "原任务已保存结果，不是浏览器草稿。", ctaText: "联系业务人员" };
function campaign(status = "pending", patch = {}) {
  const service = new CampaignReviewService(null);
  return service.output({ id: "review-A", enterprise_id: enterpriseId, campaign_id: "campaign-A", campaign_revision: 1,
    source_record_id: "task-A", generation_id: "generation-A", source_task_revision: 3, result_revision: 2,
    template_hash: campaignTemplateHash(template), template, synthetic: true, created_by_member_id: "creator-A",
    submitted_by_member_id: "submitter-A", submitted_at: time, current: true,
    decision: status === "pending" ? null : { decision: status, reason: "已复核原准确版本", reviewer_member_id: memberId, decided_at: time }, ...patch });
}
async function knowledge(status = "pending", patch = {}, sourcePatch = {}) {
  const source = { documentId: "cdocument00000000000000001", documentCode: "trade-manual", title: "不可变知识 v1", sourceRevision: 1,
    sourceDigest: sha(content), authorMemberId: "author-A", savedAt: time, content, ...sourcePatch };
  const row = { id: requestId, enterpriseId, documentId: source.documentId, sourceRevision: 1, sourceDigest: sha(content), purpose: "本企业贸易知识共享",
    authorMemberId: "author-A", applicantMemberId: "applicant-A", status, revision: status === "pending" ? 1 : 2, createdAt: time,
    decision: status === "pending" ? null : { decision: status === "approved" ? "approve" : "return", reason: "已复核原准确版本", reviewerMemberId: memberId, decidedAt: time }, ...patch };
  return new KnowledgeSharingService(null, null, { publicationForRequest: async () => null }).output({}, row, source, true);
}
const wire = { marketing: campaign(), knowledge: await knowledge() };
const clone = v => structuredClone(v);
const page = (items, n = 1, total = items.length) => ({ items, total, page: n, pageSize: 20 });
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
function fixture(overrides = {}, options = {}) {
  const saved = { marketing: clone(wire.marketing), knowledge: clone(wire.knowledge) }, calls = [];
  const raw = {
    marketing: { list: async (_e, n) => page([saved.marketing], n), detail: async () => clone(saved.marketing),
      decide: async (_id, body) => saved.marketing = campaign(body.decision, { decision: { decision: body.decision, reason: body.reason, reviewer_member_id: memberId, decided_at: time } }), ...overrides.marketing },
    knowledge: { requests: async (_e, _q, n) => page([saved.knowledge], n), read: async () => clone(saved.knowledge),
      decide: async (_id, body) => saved.knowledge = await knowledge(body.decision === "approve" ? "approved" : "returned", {
        decision: { decision: body.decision, reason: body.reason, reviewerMemberId: memberId, decidedAt: time } }), ...overrides.knowledge },
  };
  const api = Object.fromEntries(Object.entries(raw).map(([kind, methods]) => [kind, Object.fromEntries(Object.entries(methods).map(([name, fn]) => [name, (...args) => {
    calls.push({ kind, name, args }); return fn(...args);
  }]))]));
  const capabilities = { marketing: { read: true, operate: true, review: true }, knowledge: { read: true, operate: true, review: true }, ...options.capabilities };
  const who = { ...identity, ...options.identity };
  let sequence = 0;
  const c = createBusinessReviewController({ api, enterpriseId: options.enterpriseId ?? enterpriseId, identity: who, capabilities, requestKey: () => `stable-decision-key-${++sequence}` });
  const props = { api, identity: who, enterprise: { id: options.enterpriseId ?? enterpriseId, name: "已授权企业", synthetic: true }, capabilities };
  return { c, props, api, calls, saved };
}
const html = f => renderToStaticMarkup(React.createElement(BusinessReviewView, { props: f.props, state: f.c.getSnapshot(), controller: f.c }));
const ref = kind => ({ kind, value: clone(wire[kind]) });
const open = async (f, kind = "marketing") => { if (f.c.getSnapshot().kind !== kind) await f.c.selectKind(kind); await f.c.open(ref(kind)); };
const opinion = f => { f.c.editReason("人工核对意见"); f.c.chooseDecision("returned"); };

test("production serializer samples preserve original statuses/content/hashes and both decision DTO forms", async () => {
  for (const status of ["pending", "approved", "returned"]) {
    const c = campaign(status), k = await knowledge(status);
    assert.equal((await model.marketing(c, enterpriseId, new AbortController().signal)).status, status);
    const f = fixture({ knowledge: { read: async () => k } }); await open(f, "knowledge");
    assert.equal(f.c.getSnapshot().detail.value.status, status);
    assert.equal(k.source.content, content); assert.equal(k.source.sourceDigest, sha(content));
    assert.equal(c.templateHash, campaignTemplateHash(template)); assert.equal(c.decisionRevision, status === "pending" ? 0 : 1);
  }
  const marketingBody = { enterpriseId, campaignId: "campaign-A", expectedRevision: 1, expectedDecisionRevision: 0,
    decision: "returned", reason: "审核意见", idempotencyKey: "stable-decision-key-1" };
  const knowledgeBody = { enterpriseId, expectedRevision: 1, decision: "return", reason: "审核意见" };
  assert.equal(campaignReviewInput(DecideCampaignReviewDto, marketingBody).decision, "returned");
  assert.equal(sharingInput(DecideSharingDto, knowledgeBody).decision, "return");
  assert.throws(() => sharingInput(DecideSharingDto, { ...knowledgeBody, idempotencyKey: "forged" }));
  assert.throws(() => campaignReviewInput(DecideCampaignReviewDto, { ...marketingBody, decision: "return" }));
});

test("safe adapter retains cookie client prefix, exact DTO whitelist, separate pages and original no-store requests", async () => {
  const calls = [], fence = new SideEffectFence(); fence.activate();
  const api = createBusinessReviewApi(async (...args) => { calls.push(args); return {}; }, fence), signal = new AbortController().signal;
  await api.marketing.list("enterprise A", 3, signal); await api.marketing.detail("enterprise A", "campaign/A", "id /?", signal);
  const cb = { enterpriseId, campaignId: "campaign-A", expectedRevision: 1, expectedDecisionRevision: 0, decision: "approved", reason: "ok", idempotencyKey: "original-key-123456", memberId: "forged", template: "forged" };
  await api.marketing.decide("id /?", cb, signal); await api.knowledge.requests("enterprise A", "review", 2, signal);
  await api.knowledge.read(enterpriseId, "id /?", signal);
  await api.knowledge.decide("id /?", { enterpriseId, expectedRevision: 1, decision: "approve", reason: "ok", sourceDigest: "forged", idempotencyKey: "forged" }, signal);
  assert.equal(calls[0][0], "/client/plugins/ai-itrade/campaign-reviews?enterpriseId=enterprise+A&page=3&pageSize=20");
  assert.match(calls[1][0], /id%20%2F%3F\?enterpriseId=enterprise\+A&campaignId=campaign%2FA$/);
  assert.match(calls[3][0], /knowledge-sharing\/requests\?enterpriseId=enterprise\+A&queue=review&page=2&pageSize=20$/);
  assert.match(calls[4][0], /requests\/id%20%2F%3F\?enterpriseId=enterprise-A$/);
  const { memberId: _member, template: _template, ...expected } = cb; void _member; void _template;
  assert.deepEqual(JSON.parse(calls[2][1].body), expected);
  assert.deepEqual(JSON.parse(calls[5][1].body), { enterpriseId, expectedRevision: 1, decision: "approve", reason: "ok" });
  calls.forEach(([path, init]) => { assert.ok(path.startsWith("/client/")); assert.equal(init.signal, signal); assert.equal(init.cache, "no-store"); });
});

test("old success/401/403 and aborted transport cannot invalidate a new identity fence", async () => {
  for (const status of [200, 401, 403]) {
    const wait = deferred(), fence = new SideEffectFence(); fence.activate(); let denied = 0;
    const api = createBusinessReviewApi(() => wait.promise, fence, () => denied++), pending = api.marketing.list(enterpriseId, 1);
    fence.invalidate(); fence.activate(); if (status === 200) wait.resolve({}); else wait.reject({ status });
    await assert.rejects(pending, e => e.code === "UI_RESPONSE_STALE"); assert.equal(denied, 0); assert.doesNotThrow(() => fence.begin());
  }
  const wait = deferred(), fence = new SideEffectFence(), abort = new AbortController(); fence.activate(); let denied = 0;
  const pending = createBusinessReviewApi(() => wait.promise, fence, () => denied++).knowledge.read(enterpriseId, requestId, abort.signal);
  abort.abort(); wait.reject({ status: 403 }); await assert.rejects(pending, e => e.name === "AbortError");
  assert.equal(denied, 0); assert.doesNotThrow(() => fence.begin());
});

test("real 401/403 invalidates original fence and callback errors preserve original denial", async () => {
  for (const status of [401, 403]) {
    const fence = new SideEffectFence(); fence.activate(); const original = { status }; let denied = 0;
    const api = createBusinessReviewApi(async () => { throw original; }, fence, () => { denied++; throw new Error("host failure"); });
    await assert.rejects(api.marketing.list(enterpriseId, 1), e => e === original); assert.equal(denied, 1); assert.throws(() => fence.begin());
  }
});

test("independent paged lists retain original totals and correctly display empty authorized pages", async () => {
  const f = fixture({ marketing: { list: async (_e, n) => page(n === 1 ? [wire.marketing] : [], n, 41) },
    knowledge: { requests: async (_e, queue, n) => { assert.equal(queue, "review"); return page([], n, 0); } } });
  await f.c.start(); assert.equal(f.c.getSnapshot().pages.marketing.total, 41);
  await f.c.load(2); assert.equal(f.c.getSnapshot().pages.marketing.page, 2); assert.match(html(f), /当前页暂无授权审核申请/);
  await f.c.selectKind("knowledge"); assert.equal(f.c.getSnapshot().pages.knowledge.total, 0);
  await f.c.selectKind("marketing"); assert.equal(f.c.getSnapshot().pages.marketing.page, 2);
  assert.match(html(f), /原接口共 41 条/); assert.doesNotMatch(html(f), /共 42 条|全企业总量/);
});

test("missing capabilities fail closed; read remains separate from decide and types remain selectable", async () => {
  const f = fixture({}, { capabilities: { marketing: { read: true, operate: false, review: true }, knowledge: { read: false, operate: true, review: true } } });
  await f.c.start(); await open(f); opinion(f); await f.c.decide();
  assert.equal(f.calls.filter(c => c.name === "decide").length, 0); assert.equal(f.c.getSnapshot().reason, "");
  await f.c.selectKind("knowledge"); assert.equal(f.calls.filter(c => c.kind === "knowledge").length, 0);
  assert.match(html(f), /缺少此类型/); await f.c.selectKind("marketing"); assert.equal(f.c.getSnapshot().kind, "marketing");
  for (const missing of ["identity", "enterprise", "capabilities", "api"]) {
    const props = { ...f.props, [missing]: null };
    assert.match(renderToStaticMarkup(React.createElement(BusinessReviewCenter, props)), /验证当前身份/);
  }
});

test("all creator/submitter/author/applicant self-review paths are blocked in the controller", async () => {
  for (const [kind, members] of [["marketing", ["creator-A", "submitter-A"]], ["knowledge", ["author-A", "applicant-A"]]]) {
    for (const memberId of members) {
      const f = fixture({}, { identity: { memberId } }); await open(f, kind); opinion(f); await f.c.decide();
      assert.equal(f.calls.filter(c => c.name === "decide").length, 0); assert.match(html(f), /不能审核本人的申请/);
    }
  }
});

test("both original decision response forms are saved then reread from the same original record", async () => {
  for (const kind of ["marketing", "knowledge"]) for (const decision of ["approved", "returned"]) {
    const f = fixture(); await open(f, kind); f.c.editReason("已核对准确版本"); f.c.chooseDecision(decision); await f.c.decide();
    const s = f.c.getSnapshot(); assert.equal(s.detail.value.status, decision); assert.equal(s.uncertain, false); assert.match(s.notice, /已保存并重读同一/);
    const writes = f.calls.filter(c => c.name === "decide"); assert.equal(writes.length, 1);
    assert.equal(writes[0].args[1].decision, kind === "marketing" ? decision : decision === "approved" ? "approve" : "return");
    assert.equal(writes[0].args[1].expectedRevision, 1);
    assert.equal(f.calls.at(-1).name, kind === "marketing" ? "detail" : "read");
    assert.equal(f.calls.at(-1).args[kind === "marketing" ? 2 : 1], wire[kind].id);
    assert.ok(f.calls.every(c => !["publish", "withdraw", "send", "query"].includes(c.name)));
  }
});

test("409 preserves draft and choice, clears stale detail and requires explicit reread before CAS retry", async () => {
  for (const kind of ["marketing", "knowledge"]) {
    let attempts = 0;
    const f = fixture({ [kind]: { decide: async () => { attempts++; throw { status: 409 }; } } });
    await open(f, kind); opinion(f); await f.c.decide(); const s = f.c.getSnapshot();
    assert.equal(s.conflict, true); assert.equal(s.detail, null); assert.equal(s.reason, "人工核对意见"); assert.equal(s.decision, "returned");
    await f.c.decide(); assert.equal(attempts, 1); await f.c.open(); assert.equal(f.c.getSnapshot().conflict, false);
    assert.equal(f.c.getSnapshot().reason, "人工核对意见"); await f.c.decide(); assert.equal(attempts, 2);
  }
});

test("explicit campaign reread after a 409 uses the new original campaign CAS revision", async () => {
  let revision = 1, attempts = 0, saved = null;
  const f = fixture({ marketing: { detail: async () => saved ?? campaign("pending", { campaign_revision: revision }),
    decide: async (_id, body) => {
      if (++attempts === 1) { revision = 2; throw { status: 409 }; }
      return saved = campaign(body.decision, { campaign_revision: revision, decision: { decision: body.decision, reason: body.reason, reviewer_member_id: memberId, decided_at: time } });
    } } });
  await open(f); opinion(f); await f.c.selectKind("marketing"); assert.equal(f.c.getSnapshot().reason, "人工核对意见");
  await f.c.decide(); await f.c.open(); await f.c.decide();
  assert.deepEqual(f.calls.filter(c => c.name === "decide").map(c => c.args[1].expectedRevision), [1, 2]);
  assert.equal(f.c.getSnapshot().detail.value.campaignRevision, 2); assert.equal(f.c.getSnapshot().reason, "人工核对意见");
});

test("uncertain writes retain original payload and campaign idempotency, no automatic duplicate decision", async () => {
  for (const kind of ["marketing", "knowledge"]) {
    let attempts = 0;
    const f = fixture({ [kind]: { decide: async (_id, b) => {
      if (++attempts === 1) throw { status: 503 };
      return f.saved[kind] = kind === "marketing" ? campaign(b.decision, { decision: { decision: b.decision, reason: b.reason, reviewer_member_id: memberId, decided_at: time } })
        : await knowledge(b.decision === "approve" ? "approved" : "returned", { decision: { decision: b.decision, reason: b.reason, reviewerMemberId: memberId, decidedAt: time } });
    } } });
    await open(f, kind); opinion(f); await f.c.decide(); assert.equal(attempts, 1); assert.equal(f.c.getSnapshot().uncertain, true);
    f.c.editReason("changed"); await f.c.selectKind(kind === "marketing" ? "knowledge" : "marketing");
    assert.equal(f.c.getSnapshot().reason, "人工核对意见"); assert.equal(f.c.getSnapshot().kind, kind);
    await f.c.open(); assert.equal(f.c.getSnapshot().uncertain, true); await f.c.decide();
    const writes = f.calls.filter(c => c.name === "decide"); assert.deepEqual(writes[0].args[1], writes[1].args[1]);
    assert.equal(f.c.getSnapshot().detail.value.status, "returned");
    if (kind === "marketing") assert.equal(writes[0].args[1].idempotencyKey, "stable-decision-key-1");
    else assert.equal("idempotencyKey" in writes[0].args[1], false);
  }
});

test("received decision followed by failed reread retries only original GET", async () => {
  let reads = 0;
  const f = fixture({ marketing: { detail: async () => { if (++reads === 2) throw { status: 503 }; return clone(f.saved.marketing); } } });
  await open(f); opinion(f); await f.c.decide(); assert.equal(f.c.getSnapshot().received, true); assert.equal(f.c.getSnapshot().detail, null);
  await f.c.decide(); assert.equal(f.calls.filter(c => c.name === "decide").length, 1);
  await f.c.open(); assert.equal(f.calls.filter(c => c.name === "decide").length, 1); assert.equal(f.c.getSnapshot().detail.value.status, "returned");
});

test("mismatched immutable reread never claims confirmed success", async () => {
  const f = fixture({ marketing: { detail: async () => clone(wire.marketing) } });
  await open(f); opinion(f); await f.c.decide(); assert.equal(f.c.getSnapshot().conflict, true);
  assert.doesNotMatch(f.c.getSnapshot().notice, /已保存并重读同一/);
});

test("real denial clears drafts, private lists/details and retry receipts", async () => {
  for (const code of [401, 403]) for (const kind of ["marketing", "knowledge"]) {
    const f = fixture({ [kind]: { decide: async () => { throw { status: code }; } } });
    await f.c.start(); await open(f, kind); opinion(f); await f.c.decide(); const s = f.c.getSnapshot();
    assert.equal(s.denied, true); assert.equal(s.reason, ""); assert.equal(s.detail, null); assert.equal(s.reference, null);
    assert.deepEqual(s.pages, { marketing: null, knowledge: null }); assert.equal(s.received, false); assert.equal(s.uncertain, false);
    const count = f.calls.length; await f.c.load(); await f.c.decide(); assert.equal(f.calls.length, count);
  }
});

test("source 404/410 never becomes fake detail, and immutable hash mismatches fail closed", async () => {
  for (const code of [404, 410]) {
    let unavailable = false;
    const f = fixture({ knowledge: { read: async () => { if (unavailable) throw { status: code }; return clone(wire.knowledge); } } });
    await open(f, "knowledge"); opinion(f); unavailable = true; await f.c.open();
    assert.equal(f.c.getSnapshot().detail, null); assert.equal(f.c.getSnapshot().reason, "人工核对意见"); assert.equal(f.c.getSnapshot().denied, false);
    assert.doesNotMatch(html(f), /准确保存的 v1 原文/);
  }
  const bad = fixture({ knowledge: { read: async () => ({ ...clone(wire.knowledge), source: { ...wire.knowledge.source, content: "private v2" } }) } });
  await open(bad, "knowledge"); assert.equal(bad.c.getSnapshot().detail, null);
  const badCampaign = fixture({ marketing: { detail: async () => ({ ...clone(wire.marketing), templateHash: "a".repeat(64) }) } });
  await open(badCampaign); assert.equal(badCampaign.c.getSnapshot().detail, null);
});

test("historical marketing source disables decide; private knowledge draft does not replace approved v1", async () => {
  const f = fixture({ marketing: { detail: async () => ({ ...clone(wire.marketing), current: false }) }, knowledge: { read: async () => knowledge("approved") } });
  await open(f); opinion(f); await f.c.decide(); assert.equal(f.calls.filter(c => c.name === "decide").length, 0);
  assert.match(html(f), /版本或来源已变化/); await open(f, "knowledge");
  assert.equal(f.c.getSnapshot().detail.value.source.sourceRevision, 1); assert.equal(f.c.getSnapshot().detail.value.source.content, content);
  assert.doesNotMatch(html(f), /private v2/);
});

test("identity/member/project/enterprise/grant changes remount before private render and ignore late responses", async () => {
  const f = fixture(), key = renderWithHooks(BusinessReviewCenter, f.props).key;
  for (const props of [{ ...f.props, identity: { ...identity, memberId: "other" } }, { ...f.props, identity: { ...identity, sessionKey: "next" } },
    { ...f.props, identity: { ...identity, projectId: "other" } }, { ...f.props, enterprise: { ...f.props.enterprise, id: "other" } },
    { ...f.props, capabilities: { ...f.props.capabilities, marketing: { read: true, operate: false, review: false } } }]) assert.notEqual(renderWithHooks(BusinessReviewCenter, props).key, key);
  for (const late of ["success", "denial"]) {
    const waiting = deferred(), old = fixture({ marketing: { detail: () => waiting.promise } });
    const pending = old.c.open(ref("marketing")); old.c.dispose();
    const next = fixture({}, { identity: { memberId: "new-member", sessionKey: "new-session" }, enterpriseId: "enterprise-B" });
    if (late === "success") waiting.resolve(clone(wire.marketing)); else waiting.reject({ status: 401 }); await pending;
    assert.equal(old.c.getSnapshot().detail, null); assert.equal(next.c.getSnapshot().detail, null); assert.equal(next.c.getSnapshot().denied, false);
  }
});

test("ordinary cancellation preserves opinion, ignores late result and does not manufacture denial", async () => {
  let wait = null;
  const f = fixture({ marketing: { detail: async () => wait ? wait.promise : clone(wire.marketing) } });
  await open(f); opinion(f); wait = deferred(); const pending = f.c.open(); f.c.cancel(); wait.reject({ status: 403 }); await pending;
  assert.equal(f.c.getSnapshot().reason, "人工核对意见"); assert.equal(f.c.getSnapshot().denied, false); assert.equal(f.c.getSnapshot().pending, null);
});

test("identity disposal ignores a late saved POST and never starts its confirming read", async () => {
  for (const kind of ["marketing", "knowledge"]) {
    const wait = deferred(), f = fixture({ [kind]: { decide: () => wait.promise } });
    await open(f, kind); opinion(f); const pending = f.c.decide(), count = f.calls.length; f.c.dispose();
    wait.resolve(kind === "marketing" ? campaign("returned", { decision: { decision: "returned", reason: "人工核对意见", reviewer_member_id: memberId, decided_at: time } })
      : await knowledge("returned", { decision: { decision: "return", reason: "人工核对意见", reviewerMemberId: memberId, decidedAt: time } }));
    await pending; assert.equal(f.calls.length, count); assert.equal(f.c.getSnapshot().detail, null); assert.equal(f.c.getSnapshot().reason, "");
  }
});

test("cancelling an in-flight decision preserves and freezes the original request until explicit confirmation", async () => {
  const wait = deferred(), f = fixture({ marketing: { decide: () => wait.promise } });
  await open(f); opinion(f); const pending = f.c.decide(); f.c.cancel(); f.c.editReason("must not change original request");
  assert.equal(f.c.getSnapshot().uncertain, true); assert.equal(f.c.getSnapshot().reason, "人工核对意见");
  f.saved.marketing = campaign("returned", { decision: { decision: "returned", reason: "人工核对意见", reviewer_member_id: memberId, decided_at: time } });
  wait.reject({ name: "AbortError" }); await pending; await f.c.open();
  assert.equal(f.c.getSnapshot().detail.value.status, "returned"); assert.equal(f.calls.filter(c => c.name === "decide").length, 1);
});

test("reread compares immutable decision fields independently of JSON property order", async () => {
  const f = fixture({ knowledge: { read: async () => {
    const value = clone(f.saved.knowledge);
    if (value.decision) value.decision = { decidedAt: value.decision.decidedAt, reviewerMemberId: value.decision.reviewerMemberId, reason: value.decision.reason, decision: value.decision.decision };
    return value;
  } } });
  await open(f, "knowledge"); opinion(f); await f.c.decide(); assert.match(f.c.getSnapshot().notice, /已保存并重读同一/);
});

test("a changed immutable binding on the saved response cannot confirm a different source or applicant", async () => {
  const f = fixture({ knowledge: { decide: async () => knowledge("returned", {
    applicantMemberId: "different-applicant", decision: { decision: "return", reason: "人工核对意见", reviewerMemberId: memberId, decidedAt: time },
  }) } });
  await open(f, "knowledge"); opinion(f); await f.c.decide();
  assert.equal(f.c.getSnapshot().uncertain, true); assert.doesNotMatch(f.c.getSnapshot().notice ?? "", /已保存并重读同一/);
});

test("StrictMode cleanup clears old private state; stale fence suspends until fresh authorized read", async () => {
  const waiting = deferred(); let reads = 0;
  const f = fixture({ marketing: { list: async () => ++reads === 1 ? waiting.promise : page([]) } });
  const old = f.c.start(); f.c.dispose(); await f.c.start(); waiting.resolve(page([wire.marketing])); await old;
  assert.deepEqual(f.c.getSnapshot().pages.marketing.items, []);
  const stale = fixture({ marketing: { list: async () => { throw { name: "AbortError", code: "UI_RESPONSE_STALE" }; } } });
  await stale.c.start(); assert.equal(stale.c.getSnapshot().suspended, true); assert.equal(stale.c.getSnapshot().denied, false);
});

test("rendered original content escapes executable text; long reasons/IDs, loading/errors/readonly remain accessible", async () => {
  const f = fixture(); await open(f); assert.match(html(f), /&lt;img/); assert.doesNotMatch(html(f), /<img/);
  await open(f, "knowledge"); const rendered = html(f); assert.match(rendered, /&lt;script&gt;/); assert.doesNotMatch(rendered, /<script/);
  assert.match(rendered, /aria-label="审核意见"/); assert.match(rendered, /tabindex="-1"/); assert.match(rendered, /准确版本原文/);
  f.c.editReason("长理由".repeat(333)); assert.equal(f.c.getSnapshot().reason.length, 999);
  const readonly = fixture({}, { capabilities: { marketing: { read: true, operate: true, review: false } } }); await open(readonly);
  assert.match(html(readonly), /当前只读/); assert.match(html(readonly), /<fieldset disabled/);
  const waiting = deferred(), loading = fixture({ marketing: { list: () => waiting.promise } }); const pending = loading.c.start();
  assert.match(html(loading), /aria-busy="true"/); assert.match(html(loading), /正在读取原业务审核列表/);
  waiting.reject({ status: 503 }); await pending; assert.match(html(loading), /role="alert"/);
});
