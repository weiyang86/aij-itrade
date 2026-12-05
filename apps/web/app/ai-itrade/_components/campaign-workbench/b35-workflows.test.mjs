import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json",import.meta.url)),transpileOnly: true,
  compilerOptions: { module: "commonjs",moduleResolution: "node",jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({},{ get: (_target,key) => key === "__esModule" ? false : String(key) }); };
const React = require("react"),{ renderToStaticMarkup } = require("react-dom/server");
const { createActivityController } = require("./activity-state.ts");
const { createDirectPublicationController } = require("../campaign-publication/direct-state.ts");
const { DirectPublicationView } = require("../campaign-publication/direct-publication-panel.tsx");
const { createCampaignPublicationApi } = require("../campaign-publication/api.ts");
const { createLeadApi } = require("../leads/api.ts");
const { createHandoverController } = require("../marketing-collaboration/handover-state.ts");
const { HandoverView } = require("../marketing-collaboration/handover-panel.tsx");
const { createMarketingCollaborationApi } = require("../marketing-collaboration/api.ts");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");

const enterpriseId = "enterprise-A";
const template = { heading: "Industrial pumps · Singapore",body: "Saved campaign copy\nContact our export team.",ctaText: "Request a product sheet" };
const activity = { id: "campaign-A",enterpriseId,taskId: "task-A",generationId: "generation-A",resultRevision: 1,sourceTaskRevision: 1,
  revision: 3,status: "draft",heading: template.heading,synthetic: true,createdByMemberId: "member-A",createdAt: "2026-12-05T00:00:00Z",updatedAt: "2026-12-05T00:00:00Z" };
const detail = { campaign: activity,template,sourceText: template.body };
const publication = { id: "publication-A",enterpriseId,campaignId: activity.id,campaignRevision: 3,reviewId: null,publicationMode: "direct",
  publicSlug: "abcdefghijklmnopqrstuvwxyz123456",template,synthetic: true,status: "published",revision: 1,publishedAt: "2026-12-05T00:00:00Z",withdrawnAt: null };
const page = (items,pageNumber = 1) => ({ items,total: items.length,page: pageNumber,pageSize: 20 });
function deferred() { let resolve,reject; const promise = new Promise((accept,decline) => { resolve = accept; reject = decline; }); return { promise,resolve,reject }; }
function directFixture(overrides = {},permissions = {}) {
  const calls = [];
  const methods = { list: async (_enterprise,pageNumber) => page([],pageNumber),publishDirect: async () => publication,detail: async () => publication,
    withdraw: async () => ({ ...publication,status: "withdrawn",revision: 2,withdrawnAt: "2026-12-05T01:00:00Z" }),...overrides };
  const api = Object.fromEntries(Object.entries(methods).map(([method,operation]) => [method,(...args) => { calls.push({ method,args }); return operation(...args); }]));
  const campaigns = { list: async (_enterprise,pageNumber) => page([activity],pageNumber),detail: async () => detail };
  const controller = createDirectPublicationController({ api,campaigns,enterpriseId,canView: true,canOperate: true,canPublish: true,requestKey: () => "direct-request-0001",...permissions });
  const props = { api,campaignsApi: campaigns,enterprise: { id: enterpriseId,name: "示例出口企业",synthetic: true },sessionKey: "session-A",permissions: { view: true,operate: true,publish: true } };
  return { controller,calls,props };
}
const directMarkup = fixture => renderToStaticMarkup(React.createElement(DirectPublicationView,{ props: fixture.props,state: fixture.controller.getSnapshot(),controller: fixture.controller }));

test("activity list and detail read original campaign rows without creating anything",async () => {
  const calls = [];
  const controller = createActivityController({ enterpriseId,canView: true,api: {
    list: async () => { calls.push("list"); return page([activity]); },detail: async () => { calls.push("detail"); return detail; },
    create: async () => { assert.fail("GET cannot create an activity"); },
  } });
  await controller.start(); await controller.open(activity.id);
  assert.equal(controller.getSnapshot().selected.campaign.id,activity.id); assert.deepEqual(calls,["list","detail"]);
  controller.back(); assert.equal(controller.getSnapshot().selected,null);
  const denied = createActivityController({ enterpriseId,canView: true,api: { list: async () => { throw { status: 403 }; } } });
  await denied.start(); assert.equal(denied.getSnapshot().denied,true); assert.deepEqual(denied.getSnapshot().page.items,[]);
});

test("direct preview does not publish or request approval, explicit action sends no reviewId and displays real public slug",async () => {
  const fixture = directFixture(); await fixture.controller.start(activity.id);
  assert.deepEqual(fixture.calls.map(call => call.method),["list"]); assert.match(directMarkup(fixture),/确认发布活动/);
  assert.doesNotMatch(directMarkup(fixture),/审核|批准版本|public\/campaigns\//);
  await fixture.controller.publish();
  const payload = fixture.calls.find(call => call.method === "publishDirect").args[0];
  assert.deepEqual(payload,{ enterpriseId,campaignId: activity.id,expectedRevision: 3,idempotencyKey: "direct-request-0001" });
  assert.match(directMarkup(fixture),/\/ai-itrade\/public\/campaigns\/abcdefghijklmnopqrstuvwxyz123456/);
  assert.match(directMarkup(fixture),/邮件、社交平台/);
  await fixture.controller.withdraw(); assert.equal(fixture.controller.getSnapshot().published.status,"withdrawn");
  assert.doesNotMatch(directMarkup(fixture),/<a href=/);
});

test("direct publish uncertainty retries identical key, CAS conflict requires reload, missing publish permission cannot act",async () => {
  let attempts = 0;
  const fixture = directFixture({ publishDirect: async () => { if (++attempts === 1) throw { status: 503 }; return publication; } });
  await fixture.controller.start(activity.id); await fixture.controller.publish(); assert.equal(fixture.controller.getSnapshot().uncertain,true);
  await fixture.controller.choose("other"); await fixture.controller.publish();
  const writes = fixture.calls.filter(call => call.method === "publishDirect"); assert.deepEqual(writes[0].args[0],writes[1].args[0]);
  const conflict = directFixture({ publishDirect: async () => { throw { status: 409 }; } });
  await conflict.controller.start(activity.id); await conflict.controller.publish(); await conflict.controller.publish();
  assert.equal(conflict.calls.filter(call => call.method === "publishDirect").length,1); assert.equal(conflict.controller.getSnapshot().candidate.campaign.id,activity.id);
  const denied = directFixture({}, { canPublish: false }); await denied.controller.start(activity.id); await denied.controller.publish();
  assert.equal(denied.calls.some(call => call.method === "publishDirect"),false);
});

test("direct controller disposes private state and late old identity mutation cannot affect restarted session",async () => {
  const pending = deferred(); const fixture = directFixture({ publishDirect: () => pending.promise });
  await fixture.controller.start(activity.id); const operation = fixture.controller.publish(); fixture.controller.dispose();
  assert.equal(fixture.controller.getSnapshot().candidate,null); await fixture.controller.start(activity.id);
  pending.reject({ status: 403 }); await operation;
  assert.equal(fixture.controller.getSnapshot().denied,false); assert.equal(fixture.controller.getSnapshot().published,null);
  assert.equal(fixture.controller.getSnapshot().pending,false);
});

const handoverSnapshot = { recordId: "task-A",enterpriseId,title: "工业泵出海营销",revision: 1,
  creator: { memberId: "creator-A",displayName: "陈敏" },responsible: { memberId: "creator-A",displayName: "陈敏" },canHandover: true,history: [] };
function handoverFixture(overrides = {},options = {}) {
  const calls = [];
  const methods = { handoverRead: async () => handoverSnapshot,handoverMembers: async () => ({ recordId: "task-A",enterpriseId,members: [{ memberId: "member-B",displayName: "李宁" }] }),
    handoverConfirm: async (_record,body) => ({ ...handoverSnapshot,revision: body.expectedRevision+1,responsible: { memberId: body.memberId,displayName: "李宁" } }),...overrides };
  const api = Object.fromEntries(Object.entries(methods).map(([method,operation]) => [method,(...args) => { calls.push({ method,args }); return operation(...args); }]));
  const controller = createHandoverController({ api,enterpriseId,recordId: "task-A",canView: true,canOperate: true,...options });
  const props = { api,enterprise: { id: enterpriseId,name: "示例出口企业",synthetic: true },sessionKey: "session-A",memberId: "creator-A",task: { recordId: "task-A" },permissions: { view: true,operate: true,assign: false } };
  return { controller,calls,props };
}

test("task handover shows creator and responsible names, select plus explicit confirm uses responsibility CAS without assign-only UI",async () => {
  const fixture = handoverFixture(); await fixture.controller.start(); fixture.controller.select("member-B");
  const markup = renderToStaticMarkup(React.createElement(HandoverView,{ props: fixture.props,state: fixture.controller.getSnapshot(),controller: fixture.controller }));
  assert.match(markup,/创建人/); assert.match(markup,/当前负责人/); assert.match(markup,/陈敏/); assert.match(markup,/确认交接给 李宁/);
  assert.doesNotMatch(markup.replace(/<[^>]+>/g,""),/creator-A|member-B|task-A/);
  assert.equal(fixture.calls.some(call => call.method === "handoverConfirm"),false);
  await fixture.controller.confirm(); const write = fixture.calls.find(call => call.method === "handoverConfirm");
  assert.deepEqual(write.args.slice(0,2),["task-A",{ enterpriseId,memberId: "member-B",expectedRevision: 1 }]);
  assert.equal(fixture.controller.getSnapshot().snapshot.creator.memberId,"creator-A"); assert.equal(fixture.controller.getSnapshot().snapshot.responsible.memberId,"member-B");
});

test("handover conflict and unknown outcome preserve selection and require explicit refresh before another confirm",async () => {
  for (const status of [409,503]) {
    const fixture = handoverFixture({ handoverConfirm: async () => { throw { status }; } });
    await fixture.controller.start(); fixture.controller.select("member-B"); await fixture.controller.confirm(); await fixture.controller.confirm();
    assert.equal(fixture.calls.filter(call => call.method === "handoverConfirm").length,1);
    assert.equal(fixture.controller.getSnapshot().selectedMemberId,"member-B");
    await fixture.controller.refresh(); assert.equal(fixture.controller.getSnapshot().uncertain,false); assert.equal(fixture.controller.getSnapshot().conflict,false);
  }
  const denied = handoverFixture({}, { canOperate: false }); await denied.controller.start();
  assert.equal(denied.calls.some(call => call.method === "handoverMembers"),false); await denied.controller.confirm();
  assert.equal(denied.calls.some(call => call.method === "handoverConfirm"),false);
});

test("all new adapters reuse original fence, encode scope and strip authority fields",async () => {
  const calls = []; const fence = new SideEffectFence(); fence.activate();
  const client = async (path,options) => { calls.push({ path,options }); return {}; };
  const manual = createLeadApi(client,fence); const signal = new AbortController().signal;
  await manual.createManual({ enterpriseId,campaignId: activity.id,idempotencyKey: "manual-key-0001",contactName: "张明",email: "sample@example.invalid",consent: true,source: "landing-form" },signal);
  assert.deepEqual(Object.keys(JSON.parse(calls[0].options.body)).sort(),["campaignId","contactName","email","enterpriseId","idempotencyKey"]);
  await manual.list(enterpriseId,1,undefined,signal,activity.id); await manual.export(enterpriseId,signal,activity.id);
  assert.match(calls[1].path,/campaignId=campaign-A/); assert.match(calls[2].path,/campaignId=campaign-A/);
  const publishApi = createCampaignPublicationApi(client,fence); await publishApi.publishDirect({ enterpriseId,campaignId: activity.id,expectedRevision: 3,idempotencyKey: "direct-key-0001",reviewId: "fake" },signal);
  assert.match(calls[3].path,/campaign-publications\/direct$/); assert.equal("reviewId" in JSON.parse(calls[3].options.body),false);
  const handoverApi = createMarketingCollaborationApi(client,fence); await handoverApi.handoverConfirm("task-A",{ enterpriseId,memberId: "member-B",expectedRevision: 1,assignAuthorized: true },signal);
  assert.match(calls[4].path,/collaboration\/handover$/); assert.equal("assignAuthorized" in JSON.parse(calls[4].options.body),false);
  assert.ok(calls.every(call => call.options.signal === signal));
});
