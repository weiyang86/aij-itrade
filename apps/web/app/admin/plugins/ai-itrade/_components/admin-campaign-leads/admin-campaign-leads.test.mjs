import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const uiSource = readFileSync(new URL("../../../../../../../../packages/ui/src/index.ts", import.meta.url), "utf8"), ui = { exports: {} };
new Function("require", "module", "exports", require("typescript").transpileModule(uiSource, { compilerOptions: { module: 1 } }).outputText)(require, ui, ui.exports);
const Module = require("node:module"), originalLoad = Module._load;
let View, CampaignDetails, LeadDetails;
try {
  Module._load = function (name, ...args) { return name === "@aij/ui" ? ui.exports : originalLoad.call(this, name, ...args); };
  ({ AdminCampaignLeadsView: View, CampaignDetails, LeadDetails } = require("./admin-campaign-leads.tsx"));
} finally { Module._load = originalLoad; }
const React = require("react"), { renderToStaticMarkup: render } = require("react-dom/server");
const C = require("./contract.ts"), { createAdminCampaignLeadsApi: sdk, ADMIN_CAMPAIGN_LEADS_PATH: base } = require("./api.ts");
const { createAdminCampaignLeadsStore: store, failureMessage } = require("./state.ts");
const bytes = readFileSync(new URL("./fixtures/producer-wire-samples.json", import.meta.url)), envelope = JSON.parse(bytes);
const wire = Object.fromEntries(Object.entries(envelope).map(([k, v]) => [k, v.success === true ? v.data : v]));
const provenance = JSON.parse(readFileSync(new URL("./producer-provenance.json", import.meta.url)));
const compatibility = JSON.parse(readFileSync(new URL("./b35-producer-compatibility.json", import.meta.url)));
const hash = v => createHash("sha256").update(v).digest("hex"), copy = v => structuredClone(v);
const e = wire.directory.enterprises[0].id, c = wire.campaignDetail.campaign.id, l = wire.leadDetail.lead.id;
const rights = { allowedKinds: ["campaign", "lead"], canViewCampaigns: true, canViewLeads: true };
const page = (items, p = 1, total = items.length) => ({ items, page: p, pageSize: 20, total });
const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
function fixture(authority = rights, initial = {}) {
  const calls = [], api = {
    async enterprises(k) { calls.push(["directory", k]); return copy(wire.directory); },
    async campaigns(id, p) { calls.push(["campaigns", id, p]); return page([copy(wire.campaigns.items[0])], p, p === 1 ? 1 : 21); },
    async leads(id, p) { calls.push(["leads", id, p]); return page([copy(wire.leads.items[0])], p, p === 1 ? 1 : 21); },
    async campaign(id, r) { calls.push(["campaign", id, r]); return copy(wire.campaignDetail); },
    async lead(id, r) { calls.push(["lead", id, r]); return copy(wire.leadDetail); },
    async audit(k, id, r, p) { calls.push(["audit", k, id, r, p]); return page([], p, p === 1 ? 0 : 21); },
  }, s = store(api, authority, initial);
  const start = async (k = "campaign") => { await s.directory(k); await s.choose(k, e); };
  return { api, s, calls, start, props: { ...authority, api, identityKey: "trusted-session" } };
}

test("frozen actual producer bytes and both DTO families are consumed without envelope duplication", () => {
  assert.equal(hash(bytes), provenance.sources[".artifacts/producer-samples.json"]);
  assert.deepEqual(C.directory(wire.directory), wire.directory);
  assert.deepEqual(C.page(wire.campaigns, 1, C.campaign), wire.campaigns);
  assert.deepEqual(C.page(wire.campaignsEmpty, 1, C.campaign), wire.campaignsEmpty);
  assert.deepEqual(C.page(wire.leads, 1, C.lead), wire.leads);
  assert.deepEqual(C.page(wire.leadsEmpty, 1, C.lead), wire.leadsEmpty);
  assert.deepEqual(C.campaignDetail(wire.campaignDetail, e, c), wire.campaignDetail);
  assert.deepEqual(C.leadDetail(wire.leadDetail, e, l), wire.leadDetail);
});
test("actual producer serializer execution matches frozen consumer sample (synthetic row, no DB/HTTP)", () => {
  const producer = process.env.API_PRODUCER_ROOT || fileURLToPath(new URL("../../../../../../../../apps/api/src/plugins/ai-itrade/admin-campaign-leads", import.meta.url));
  for (const name of ["contracts.ts", "serializers.ts", "contract.samples.ts"]) assert.equal(hash(readFileSync(resolve(producer, name))), compatibility.sources[name], `producer drift: ${name}`);
  const actual = require(resolve(producer, "contract.samples.ts")).producerSamples();
  for (const name of Object.keys(actual)) assert.deepEqual(actual[name], wire[name], name);
  const metadata = require(resolve(producer, "serializers.ts")).auditMetadata({ id: "audit-sample", action: "campaign.create",
    status: "success", actorId: null, correlationId: "correlation-sample", createdAt: new Date("2026-12-01T00:00:00.000Z"), privateInput: "excluded" });
  assert.deepEqual(C.audit(metadata), metadata); assert.equal("privateInput" in metadata, false);
});
test("direct publication and manual lead contracts accept only explicit null references", () => {
  const direct = copy(wire.campaignDetail.campaign);
  direct.publication.reviewId = null;
  assert.equal(C.campaign(direct).publication.reviewId, null);
  const manual = copy(wire.leadDetail.lead);
  manual.publicationId = null;
  assert.equal(C.lead(manual).publicationId, null);
  assert.throws(() => C.campaign({ ...direct, publication: { ...direct.publication, reviewId: undefined } }));
  assert.throws(() => C.lead({ ...manual, publicationId: undefined }));
});

test("SDK uses exact per-feature directory, list, detail and audit original request routes", async () => {
  const calls = [], api = sdk(async path => {
    calls.push(path); return path.endsWith("-enterprises") ? wire.directory : path.includes("/audit?") ? wire.audit
      : path.includes("/campaigns?") ? wire.campaigns : path.includes("/leads?") ? wire.leads
      : path.includes("/campaigns/") ? wire.campaignDetail : wire.leadDetail;
  });
  await api.enterprises("campaign"); await api.enterprises("lead"); await api.campaigns(e, 1); await api.leads(e, 1);
  await api.campaign(e, c); await api.lead(e, l); await api.audit("campaign", e, c, 1); await api.audit("lead", e, l, 1);
  assert.deepEqual(calls, [`${base}/campaign-enterprises`, `${base}/lead-enterprises`,
    `${base}/campaigns?enterpriseId=${e}&page=1&pageSize=20`, `${base}/leads?enterpriseId=${e}&page=1&pageSize=20`,
    `${base}/campaigns/${c}?enterpriseId=${e}`, `${base}/leads/${l}?enterpriseId=${e}`,
    `${base}/campaigns/${c}/audit?enterpriseId=${e}&page=1&pageSize=20`, `${base}/leads/${l}/audit?enterpriseId=${e}&page=1&pageSize=20`]);
});
test("SDK preserves original AuthException/RequestFailure and cancellation objects", async () => {
  for (const error of [{ status: 403 }, new DOMException("cancelled", "AbortError")]) await assert.rejects(sdk(async () => { throw error; }).enterprises("lead"), v => v === error);
  assert.match(failureMessage(new DOMException("cancelled", "AbortError")), /取消/); assert.doesNotMatch(failureMessage(new DOMException("cancelled", "AbortError")), /401|登录/);
});
test("strict parser rejects unmasked contacts, private additions and wrong enterprise/version", () => {
  for (const patch of [{ maskedName: "Alice" }, { maskedEmail: "alice@example.test" }, { maskedPhone: "13800000000" }, { notes: "private" }, { enterpriseId: "foreign" }, { followup: { ...wire.leadDetail.lead.followup, text: "private" } }])
    assert.throws(() => C.leadDetail({ lead: { ...wire.leadDetail.lead, ...patch } }, e, l));
  assert.throws(() => C.campaignDetail({ ...wire.campaignDetail, sourceResult: { ...wire.campaignDetail.sourceResult, resultRevision: 999 } }, e, c));
  assert.throws(() => C.campaign({ ...wire.campaigns.items[0], publication: { ...wire.campaigns.items[0].publication, currentValidity: "published" } }));
  assert.throws(() => C.campaign({ ...wire.campaigns.items[0], status: "published" }));
});
test("envelopes, malformed ISO dates, duplicate IDs and wrong pages fail closed", () => {
  assert.throws(() => C.directory(envelope.directory));
  assert.throws(() => C.campaign({ ...wire.campaigns.items[0], createdAt: "2026-12-01" }));
  assert.throws(() => C.page(page([wire.leads.items[0], wire.leads.items[0]]), 1, C.lead));
  assert.throws(() => C.page({ ...wire.leads, pageSize: 50 }, 1, C.lead));
  assert.throws(() => C.page({ ...wire.leads, total: -1 }, 1, C.lead));
  assert.throws(() => C.page(wire.leads, 2, C.lead));
});
test("SDK validates identifiers/kind/page before issuing any request", async () => {
  let calls = 0; const api = sdk(async () => { calls++; });
  for (const run of [() => api.lead(e, "../secret"), () => api.campaigns("foreign?grant=yes", 1), () => api.leads(e, 0), () => api.enterprises("union")]) await assert.rejects(run());
  assert.equal(calls, 0);
});
test("each feature needs both trusted route allowance and its own functional permission", async () => {
  for (const authority of [{ ...rights, allowedKinds: ["lead"], canViewLeads: false }, { ...rights, allowedKinds: ["campaign"], canViewCampaigns: false }, { ...rights, allowedKinds: [] }]) {
    const f = fixture(authority); for (const k of ["campaign", "lead"]) { await f.start(k); await f.s.detail(k, k === "campaign" ? c : l); } assert.equal(f.calls.length, 0);
  }
  const leadOnly = fixture({ ...rights, allowedKinds: ["lead"], canViewCampaigns: false }); await leadOnly.start("lead"); await leadOnly.s.detail("lead", l);
  assert.equal(leadOnly.calls.some(v => v[0] === "campaign" || v[0] === "campaigns" || v[1] === "campaign"), false);
});
test("deep target is read only after exact feature directory authorizes its enterprise", async () => {
  const f = fixture(rights, { initialKind: "lead", initialEnterpriseId: e, initialRecordId: l }); await f.s.directory("lead");
  assert.equal(f.s.getSnapshot().lead.detail.lead.id, l); assert.equal(f.calls[0][0], "directory");
  const bad = fixture(rights, { initialKind: "campaign", initialEnterpriseId: "not-authorized", initialRecordId: c }); await bad.s.directory("campaign");
  assert.equal(bad.calls.length, 1); assert.equal(bad.s.getSnapshot().campaign.enterpriseId, "not-authorized"); assert.match(bad.s.getSnapshot().campaign.directoryError, /不在/);
});
test("React Strict effect replay restores the initial trusted target without stale first-lifetime data", async () => {
  const f = fixture(rights, { initialKind: "campaign", initialEnterpriseId: e, initialRecordId: c });
  const late = deferred(); f.api.enterprises = () => late.promise; const first = f.s.directory("campaign");
  f.s.dispose(); f.s.activate(); f.api.enterprises = async () => wire.directory; await f.s.directory("campaign");
  late.resolve({ ...wire.directory, enterprises: [] }); await first;
  assert.equal(f.s.getSnapshot().campaign.detail.campaign.id, c); assert.equal(f.s.getSnapshot().campaign.enterpriseId, e);
});
test("campaign and lead directories never substitute for each other, and lists have separate pages", async () => {
  const f = fixture(); await f.start(); await f.start("lead"); await f.s.list("campaign", 2);
  assert.equal(f.s.getSnapshot().campaign.page, 2); assert.equal(f.s.getSnapshot().lead.page, 1);
  f.api.enterprises = async k => k === "lead" ? { ...wire.directory, enterprises: [] } : wire.directory; await f.s.directory("lead");
  assert.equal(f.s.getSnapshot().lead.rows, null); assert.equal(f.s.getSnapshot().campaign.rows.page, 2);
  await f.s.choose("lead", e); assert.equal(f.s.getSnapshot().lead.rows, null);
});
test("nonempty/empty/error use actual contracts; failures retain selection and own page", async () => {
  const f = fixture(); await f.start(); await f.s.list("campaign", 2); f.api.campaigns = async () => { throw { status: 503 }; }; await f.s.list("campaign");
  const s = f.s.getSnapshot().campaign; assert.equal(s.rows, null); assert.equal(s.page, 2); assert.equal(s.enterpriseId, e); assert.match(s.error, /503/);
  f.api.campaigns = async () => copy(wire.campaignsEmpty); await f.s.list("campaign", 1); assert.equal(f.s.getSnapshot().campaign.rows.total, 0);
});
test("failed directory refresh clears content, retains selection, and blocks stale reads", async () => {
  const f = fixture(); await f.start(); await f.s.detail("campaign", c); const d = deferred(); f.api.enterprises = () => d.promise;
  const refresh = f.s.directory("campaign"); const count = f.calls.length; await f.s.list("campaign"); assert.equal(f.calls.length, count);
  assert.equal(f.s.getSnapshot().campaign.detail, null); d.reject({ status: 503 }); await refresh;
  assert.equal(f.s.getSnapshot().campaign.enterpriseId, e); assert.equal(f.s.getSnapshot().campaign.rows, null); assert.match(f.s.getSnapshot().campaign.directoryError, /503/);
});
test("out-of-order pages, enterprise changes and closed detail never restore old content", async () => {
  const f = fixture(); await f.start(); const late = deferred(); f.api.campaigns = (_e, p) => p === 1 ? late.promise : Promise.resolve(page([], 2, 21));
  const read = f.s.list("campaign", 1); await f.s.list("campaign", 2); late.resolve(wire.campaigns); await read; assert.equal(f.s.getSnapshot().campaign.rows.page, 2);
  const details = deferred(); f.api.campaign = () => details.promise; const open = f.s.detail("campaign", c); f.s.closeDetail("campaign"); details.resolve(wire.campaignDetail); await open; assert.equal(f.s.getSnapshot().campaign.detail, null);
  const old = deferred(), e2 = "enterprise-second"; f.api.enterprises = async () => ({ ...wire.directory, enterprises: [...wire.directory.enterprises, { id: e2, name: "Second", synthetic: true }] }); await f.s.directory("campaign");
  f.api.campaigns = id => id === e ? old.promise : Promise.resolve(page([])); const pending = f.s.list("campaign"); await f.s.choose("campaign", e2); old.resolve(wire.campaigns); await pending;
  assert.equal(f.s.getSnapshot().campaign.enterpriseId, e2); assert.equal(f.s.getSnapshot().campaign.rows.total, 0);
});
test("403 clears its feature; 401 clears all content and fences other late readers", async () => {
  for (const status of [401, 403]) {
    const f = fixture(); await f.start(); await f.start("lead"); const late = deferred(); f.api.leads = () => late.promise; const pending = f.s.list("lead");
    f.api.campaigns = async () => { throw { status }; }; await f.s.list("campaign"); late.resolve(wire.leads); await pending;
    const s = f.s.getSnapshot(); assert.equal(s.campaign.directory, null); assert.equal(s.campaign.rows, null); assert.equal(s.campaign.rejected, true); assert.equal(s.campaign.enterpriseId, e);
    if (status === 401) { assert.equal(s.lead.rows, null); assert.equal(s.lead.rejected, true); }
  }
});
test("identity/rights disposal invalidates late directory/detail and clears selections", async () => {
  const f = fixture(); await f.start(); const d = deferred(); f.api.campaign = () => d.promise; const pending = f.s.detail("campaign", c);
  f.s.dispose(); d.resolve(wire.campaignDetail); await pending; assert.equal(f.s.getSnapshot().campaign.enterpriseId, ""); assert.equal(f.s.getSnapshot().campaign.detail, null);
  const empty = fixture(); const directory = deferred(); empty.api.enterprises = () => directory.promise; const read = empty.s.directory("lead"); empty.s.dispose(); directory.resolve(wire.directory); await read; assert.equal(empty.s.getSnapshot().lead.directory, null);
});
test("detail and audit reject errors independently; wrong record cannot be shown", async () => {
  const f = fixture(); await f.start("lead"); f.api.audit = async () => { throw { status: 503 }; }; await f.s.detail("lead", l);
  assert.equal(f.s.getSnapshot().lead.detail.lead.id, l); assert.match(f.s.getSnapshot().lead.auditError, /503/);
  f.api.lead = async () => ({ lead: { ...wire.leadDetail.lead, id: "wrong" } }); await f.s.detail("lead", l); assert.equal(f.s.getSnapshot().lead.detail, null);
  for (const status of [404, 409]) { f.api.lead = async () => { throw { status }; }; await f.s.detail("lead", l); assert.match(f.s.getSnapshot().lead.detailError, new RegExp(String(status))); }
});
test("late audit from a closed detail cannot populate another detail, and audit pages are independent", async () => {
  const f = fixture(); await f.start(); await f.start("lead"); await f.s.detail("campaign", c); await f.s.detail("lead", l);
  await f.s.audit("campaign", 2); assert.equal(f.s.getSnapshot().campaign.auditPage, 2); assert.equal(f.s.getSnapshot().lead.auditPage, 1);
  const late = deferred(); f.api.audit = () => late.promise; const pending = f.s.audit("campaign", 1); f.s.closeDetail("campaign");
  late.resolve(wire.audit); await pending; assert.equal(f.s.getSnapshot().campaign.audit, null); assert.equal(f.s.getSnapshot().campaign.detailId, "");
});
test("actual Foundation PageHeading/AntD and source-version/history/validity details render accurately", async () => {
  const f = fixture(); await f.start(); const html = render(React.createElement(View, { props: f.props, state: f.s.getSnapshot(), store: f.s }));
  assert.match(html, /admin-page-heading/); assert.match(html, /admin-table-panel/); assert.match(html, /导出暂不可用/); assert.match(html, /当前有效性未知/);
  const details = render(React.createElement(CampaignDetails, { value: wire.campaignDetail, props: f.props }));
  for (const value of ["Saved campaign version body", "Saved selected result version", "选定版本", "review-sample", "publication-sample", "当前有效性未知"]) assert.ok(details.includes(value), value);
  assert.doesNotMatch(details, /<a |查看原来源/);
  const allowed = render(React.createElement(CampaignDetails, { value: wire.campaignDetail, props: { ...f.props, canOpenSource: s => s.kind === "marketing-task", onOpenSource() {} } }));
  assert.equal((allowed.match(/查看原来源/g) ?? []).length, 1); assert.doesNotMatch(allowed, /href=/);
  const lead = render(React.createElement(LeadDetails, { value: { lead: { ...wire.leadDetail.lead, id: "L".repeat(128) } } }));
  assert.match(lead, /L{128}/); assert.match(lead, /脱敏/); assert.match(lead, /campaign-sample/); assert.doesNotMatch(lead, /Saved campaign|查看原来源/);
});
