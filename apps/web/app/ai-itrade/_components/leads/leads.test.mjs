import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";
const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { createLeadController, createPublicLeadController, validateLeadExport, leadError } = require("./state.ts");
const { createLeadApi, createPublicLeadApi } = require("./api.ts");
const { LeadManagementView, LeadManagementPanel } = require("./lead-management-panel.tsx");
const { PublicLeadFormView } = require("./public-lead-form.tsx");
const { SideEffectFence } = require("../../_host/side-effect-fence.ts");
const row = (patch = {}) => ({ id: "lead-A", enterpriseId: "enterprise-A", publicationId: "publication-A", campaignId: "campaign-A", sourceRecordId: "task-A",
  contactName: "Synthetic Contact", email: "synthetic@example.invalid", company: "合成企业", phone: "000000", message: "Synthetic message", consent: true,
  consentAt: "2026-11-29T00:00:00Z", status: "new", note: "", revision: 1, synthetic: true, createdAt: "2026-11-29T00:00:00Z", updatedAt: "2026-11-29T00:00:00Z", ...patch });
const detail = (patch = {}) => { const lead = row(patch); return { lead, changes: Array.from({ length: lead.revision - 1 }, (_, i) => ({ revision: lead.revision - i,
  status: lead.status, note: lead.note, actorMemberId: "member-A", createdAt: "2026-11-29T00:00:00Z" })) }; };
const exported = (patch = {}) => ({ filename: "leads-enterprise-A.csv", enterpriseId: "enterprise-A", contentType: "text/csv;charset=utf-8", csv: '\ufeff"联系人"\r\n"Synthetic"\r\n', total: 1, ...patch });
const permissions = { view: true, operate: true, export: true };
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
function fixture(overrides = {}, options = {}) {
  const calls = [], downloads = [];
  const methods = { list: async (_enterprise, page) => ({ items: [row()], page, pageSize: 20, total: 1 }), detail: async () => detail(),
    update: async (_id, body) => detail({ revision: body.expectedRevision + 1, status: body.status, note: body.note.trim() }), export: async () => exported(), ...overrides };
  const api = Object.fromEntries(Object.entries(methods).map(([name, fn]) => [name, (...args) => { calls.push({ name, args }); return fn(...args); }]));
  const onExport = value => downloads.push(value);
  const controller = createLeadController({ api, enterpriseId: "enterprise-A", permissions, onExport, ...options });
  const props = { enterprise: { id: "enterprise-A", name: "合成企业", synthetic: true }, sessionKey: "identity-A", permissions, api, onExport };
  return { api, controller, calls, downloads, props };
}
function html(f, props = {}) { return renderToStaticMarkup(React.createElement(LeadManagementView, { props: { ...f.props, ...props }, controller: f.controller, state: f.controller.getSnapshot() })); }
function publicFixture(submit = async () => ({ received: true })) {
  const calls = [], controller = createPublicLeadController({ slug: "published-slug", api: { submit: (...args) => { calls.push(args); return submit(...args); } } });
  for (const [key, value] of Object.entries({ contactName: "Synthetic Contact", email: "synthetic@example.invalid", company: "合成企业", phone: "000000", message: "Synthetic message", consent: true })) controller.edit(key, value);
  return { controller, calls };
}

test("initial lead uses the original authorized detail endpoint and an unmounted startup cannot load private data", async () => {
  const f = fixture(); await f.controller.start("lead-A");
  assert.equal(f.controller.getSnapshot().detail.lead.id, "lead-A");
  assert.deepEqual(f.calls.find(call => call.name === "detail").args.slice(0, 2), ["enterprise-A", "lead-A"]);
  const old = deferred(), stale = fixture({ list: () => old.promise });
  const pending = stale.controller.start("lead-A"); stale.controller.dispose();
  old.resolve({ items: [], total: 0, page: 1, pageSize: 20 }); await pending;
  assert.equal(stale.calls.filter(call => call.name === "detail").length, 0);
});

test("SDK adapters forward exact protected and public routes/body, preserve signals, and strip runtime authority extras", async () => {
  const calls = [], fence = new SideEffectFence(); fence.activate();
  const api = createLeadApi(async (...args) => { calls.push(args); return {}; }, fence), signal = new AbortController().signal;
  await api.list("enterprise A", 2, "contacted", signal); await api.detail("enterprise A", "lead/A", signal);
  await api.update("lead/A", { enterpriseId: "enterprise A", expectedRevision: 2, status: "closed", note: "Synthetic note", owner: "ignored" }, signal);
  await api.export("enterprise A", signal);
  assert.equal(calls[0][0], "/client/plugins/ai-itrade/leads?enterpriseId=enterprise+A&page=2&pageSize=20&status=contacted");
  assert.equal(calls[1][0], "/client/plugins/ai-itrade/leads/lead%2FA?enterpriseId=enterprise+A");
  assert.deepEqual(JSON.parse(calls[2][1].body), { enterpriseId: "enterprise A", expectedRevision: 2, status: "closed", note: "Synthetic note" });
  assert.equal(calls[3][0], "/client/plugins/ai-itrade/leads/export?enterpriseId=enterprise+A");
  calls.forEach(call => assert.equal(call[1].signal, signal));
  const cids = calls.map(call => call[1].headers.get("X-Correlation-Id"));
  assert.equal(new Set(cids).size, 4); cids.forEach(cid => assert.match(cid, /^[a-f0-9-]{36}$/));
  const publicApi = createPublicLeadApi(async (...args) => { calls.push(args); return { received: true }; });
  await publicApi.submit("slug/A", { contactName: "Synthetic", email: "a@example.invalid", consent: true, enterpriseId: "ignored", owner: "ignored" }, signal);
  assert.equal(calls[4][0], "/public/plugins/ai-itrade/campaigns/slug%2FA/leads");
  assert.deepEqual(JSON.parse(calls[4][1].body), { contactName: "Synthetic", email: "a@example.invalid", consent: true });
});
test("original per-request CID survives SDK error for internal/public support correlation", async () => {
  let observed;
  const api = createPublicLeadApi(async (_path, options) => { observed = options.headers.get("X-Correlation-Id"); throw Object.assign(new Error("Rejected"), { status: 400 }); });
  await assert.rejects(api.submit("slug", { contactName: "Synthetic", email: "a@example.invalid", consent: true }), e => e.correlationId === observed && e.status === 400);
});
test("late old 403 cannot invalidate new host fence or call its denial handler; current denial invalidates", async () => {
  const wait = deferred(), fence = new SideEffectFence(); fence.activate(); let denied = 0;
  const api = createLeadApi(() => wait.promise, fence, () => denied++);
  const result = api.list("enterprise-A", 1); fence.invalidate(); fence.activate(); wait.reject({ status: 403 });
  await assert.rejects(result, e => e.code === "UI_RESPONSE_STALE"); assert.equal(denied, 0); assert.doesNotThrow(() => fence.begin());
  const current = createLeadApi(async () => { throw { status: 401 }; }, fence, () => denied++);
  await assert.rejects(current.list("enterprise-A", 1), e => e.status === 401); assert.equal(denied, 1); assert.throws(() => fence.begin());
});
test("CAS conflict keeps input, reload advances expectedRevision while retaining it, and explicit save appends new version", async () => {
  let first = true;
  const f = fixture({ detail: async () => detail(first ? {} : { revision: 2, status: "qualified", note: "Other writer" }),
    update: async (_id, body) => { if (first) { first = false; throw { status: 409 }; } return detail({ revision: body.expectedRevision + 1, status: body.status, note: body.note }); } });
  await f.controller.start(); await f.controller.open("lead-A"); f.controller.edit("status", "contacted"); f.controller.edit("note", "Keep my synthetic input");
  await f.controller.save(); assert.equal(f.controller.getSnapshot().conflict, true); assert.equal(f.controller.getSnapshot().editor.note, "Keep my synthetic input");
  await f.controller.save(); assert.equal(f.calls.filter(c => c.name === "update").length, 1);
  await f.controller.reload(); assert.equal(f.controller.getSnapshot().detail.lead.revision, 2); assert.equal(f.controller.getSnapshot().editor.note, "Keep my synthetic input");
  assert.equal(f.controller.getSnapshot().conflict, false); assert.equal(f.controller.getSnapshot().dirty, true);
  await f.controller.save(); assert.equal(f.calls.at(-1).args[1].expectedRevision, 2); assert.equal(f.controller.getSnapshot().detail.lead.revision, 3); assert.equal(f.controller.getSnapshot().dirty, false);
});
test("uncertain save requires reload and unsaved input prevents changing selected lead", async () => {
  const f = fixture({ update: async () => { throw { status: 503 }; } });
  await f.controller.open("lead-A"); f.controller.edit("note", "Keep input"); await f.controller.open("lead-B");
  assert.equal(f.calls.filter(c => c.name === "detail").length, 1); assert.equal(f.controller.getSnapshot().detail.lead.id, "lead-A");
  await f.controller.save(); assert.equal(f.controller.getSnapshot().conflict, true); assert.equal(f.controller.getSnapshot().editor.note, "Keep input");
});
test("disposal clears contacts/input and suppresses late detail success from previous identity", async () => {
  const wait = deferred(), f = fixture({ detail: () => wait.promise });
  const operation = f.controller.open("lead-A"); const signal = f.calls[0].args[2]; f.controller.dispose();
  assert.equal(signal.aborted, true); wait.resolve(detail()); await operation;
  assert.equal(f.controller.getSnapshot().detail, null); assert.equal(f.controller.getSnapshot().editor.note, "");
});
test("current 403 purges already loaded PII and pending input; removed view permission suppresses subsequent requests", async () => {
  let deny = false;
  const f = fixture({ list: async (_e, page) => { if (deny) throw { status: 403 }; return { items: [row()], page, pageSize: 20, total: 1 }; } });
  await f.controller.open("lead-A"); f.controller.edit("note", "Private input"); deny = true; await f.controller.list();
  const state = f.controller.getSnapshot(); assert.equal(state.detail, null); assert.deepEqual(state.page.items, []); assert.equal(state.editor.note, "");
  assert.match(state.error, /无权/); const count = f.calls.length; await f.controller.open("lead-A"); assert.equal(f.calls.length, count);
});
test("read-only state keeps viewing but cannot mutate or export when capability is absent", async () => {
  const readonly = { view: true, operate: false, export: false }, f = fixture({}, { permissions: readonly });
  await f.controller.start(); await f.controller.open("lead-A"); f.controller.edit("note", "blocked"); await f.controller.save(); await f.controller.export();
  assert.equal(f.controller.getSnapshot().editor.note, ""); assert.equal(f.calls.some(c => c.name === "update" || c.name === "export"), false);
  assert.match(html(f, { permissions: readonly }), /当前为只读/); assert.match(html(f, { permissions: readonly }), /没有线索导出权限/);
});
test("late export after disposal or removed export capability cannot invoke the host download sink", async () => {
  for (const dispose of [true, false]) {
    const wait = deferred(), f = fixture({ export: () => wait.promise }); const operation = f.controller.export();
    if (dispose) f.controller.dispose(); else f.controller.setPermissions({ view: true, operate: true, export: false });
    wait.resolve(exported()); await operation; assert.equal(f.downloads.length, 0);
  }
});
test("export keeps exact receipt identity for the original one-use download sink; revalidation revokes it", async () => {
  const fence = new SideEffectFence(); fence.activate(); const value = exported(); let downloaded = 0;
  const api = createLeadApi(async () => value, fence), result = await api.export("enterprise-A");
  assert.equal(validateLeadExport(result, "enterprise-A"), value);
  fence.deliver(result, () => downloaded++); assert.equal(downloaded, 1); assert.throws(() => fence.deliver(result, () => downloaded++));
  const next = await api.export("enterprise-A"); fence.invalidate(); fence.activate(); assert.throws(() => fence.deliver(next, () => downloaded++)); assert.equal(downloaded, 1);
  for (const patch of [{ enterpriseId: "enterprise-other" }, { filename: "../../leads.csv" }, { contentType: "text/html" }, { total: -1 }, { csv: "no BOM" }]) assert.throws(() => validateLeadExport(exported(patch), "enterprise-A"));
});
test("malformed/foreign enterprise detail never populates contacts", async () => {
  for (const response of [detail({ enterpriseId: "enterprise-other" }), { ...detail({ revision: 2 }), changes: [] }, { ...detail(), changes: [{ revision: 9 }] }]) {
    const f = fixture({ detail: async () => response }); await f.controller.open("lead-A"); assert.equal(f.controller.getSnapshot().detail, null); assert.ok(f.controller.getSnapshot().error);
  }
});
test("public consent gates submission; pending requests do not double submit; success clears contact inputs and exposes only generic receipt", async () => {
  const wait = deferred(), f = publicFixture(() => wait.promise);
  f.controller.edit("consent", false); await f.controller.submit(); assert.equal(f.calls.length, 0);
  f.controller.edit("consent", true); const operation = f.controller.submit(); await f.controller.submit(); assert.equal(f.calls.length, 1);
  assert.equal(f.controller.getSnapshot().pending, true); wait.resolve({ received: true }); await operation;
  assert.equal(f.controller.getSnapshot().received, true); assert.equal(f.controller.getSnapshot().input.email, ""); await f.controller.submit(); assert.equal(f.calls.length, 1);
  const markup = renderToStaticMarkup(React.createElement(PublicLeadFormView, { state: f.controller.getSnapshot(), controller: f.controller }));
  assert.match(markup, /已收到您的信息/); assert.doesNotMatch(markup, /synthetic@example.invalid|lead-A/);
});
test("429 pauses public submissions without retry loop and retains input; withdrawn 404 stops submission", async () => {
  for (const status of [429, 404]) {
    const f = publicFixture(async () => { throw { status }; }); await f.controller.submit(); await f.controller.submit();
    assert.equal(f.calls.length, 1); assert.equal(f.controller.getSnapshot().input.contactName, "Synthetic Contact");
    assert.equal(f.controller.getSnapshot()[status === 429 ? "rateLimited" : "unavailable"], true);
  }
});
test("public 400/503 retains input and old slug completion is cancelled on unmount", async () => {
  const invalid = publicFixture(async () => { throw { status: 400, correlationId: "cid-public-1" }; }); await invalid.controller.submit();
  assert.equal(invalid.controller.getSnapshot().input.email, "synthetic@example.invalid"); assert.match(invalid.controller.getSnapshot().error, /cid-public-1/);
  const wait = deferred(), f = publicFixture(() => wait.promise), operation = f.controller.submit(); f.controller.dispose(); wait.resolve({ received: true }); await operation;
  assert.equal(f.controller.getSnapshot().received, false); assert.equal(f.controller.getSnapshot().input.email, "");
  assert.doesNotMatch(leadError({ status: 400, correlationId: "<script>" }), /script/);
});
test("server-rendered forms have native labels/required consent, read-only controls, empty/loading/error states, and escaped text", async () => {
  const f = fixture(); assert.match(html(f), /列表尚未加载/); await f.controller.start(); await f.controller.open("lead-A");
  assert.match(html(f), /访客表单授权/); assert.match(html(f), /跟进历史/); assert.match(html(f), /暂无|尚无/);
  const publicForm = publicFixture(), markup = renderToStaticMarkup(React.createElement(PublicLeadFormView, { state: publicForm.controller.getSnapshot(), controller: publicForm.controller }));
  assert.match(markup, /type="email"/); assert.match(markup, /type="tel"/); assert.match(markup, /type="checkbox" required=""/); assert.match(markup, /maxLength="2000"/);
  assert.doesNotMatch(markup, /localStorage|dangerouslySetInnerHTML/);
  const blank = renderToStaticMarkup(React.createElement(LeadManagementPanel, { ...f.props, sessionKey: "" })); assert.match(blank, /请选择已授权企业/);
});

test("manual creation within selected activity shows source badge and recorder without fabricating consent",async () => {
  const manual = detail({ publicationId: null,source: "manual",recordedByMemberId: "member-A",recordedByName: "陈敏",consent: null,consentAt: null });
  const fixtureValue = fixture({ createManual: async () => manual },{ campaignId: "campaign-A",requestKey: () => "manual-request-0001" });
  await fixtureValue.controller.start();
  fixtureValue.controller.editManual("contactName","Synthetic Contact"); fixtureValue.controller.editManual("email","synthetic@example.invalid");
  await fixtureValue.controller.createManual();
  const payload = fixtureValue.calls.find(call => call.name === "createManual").args[0];
  assert.equal(payload.campaignId,"campaign-A"); assert.equal("consent" in payload,false);
  const markup = html(fixtureValue,{ campaign: { id: "campaign-A",heading: "工业泵活动" } });
  assert.match(markup,/手工录入/); assert.match(markup,/陈敏/); assert.match(markup,/无访客表单授权记录/); assert.match(markup,/type="email" required/);
  assert.equal(fixtureValue.controller.getSnapshot().manual.email,""); assert.equal(fixtureValue.controller.getSnapshot().detail.lead.source,"manual");
});

test("manual unknown result retries exact payload while activity filter and identity fence reject stale contacts",async () => {
  let attempts = 0;
  const manual = detail({ publicationId: null,source: "manual",recordedByMemberId: "member-A",consent: null,consentAt: null });
  const fixtureValue = fixture({ createManual: async () => { if (++attempts === 1) throw { status: 503 }; return manual; } },{ campaignId: "campaign-A",requestKey: () => "manual-request-0001" });
  await fixtureValue.controller.start(); assert.equal(fixtureValue.calls[0].args[4],"campaign-A");
  fixtureValue.controller.editManual("contactName","Synthetic Contact"); fixtureValue.controller.editManual("email","synthetic@example.invalid");
  await fixtureValue.controller.createManual(); fixtureValue.controller.editManual("email","changed@example.invalid"); await fixtureValue.controller.createManual();
  const writes = fixtureValue.calls.filter(call => call.name === "createManual"); assert.deepEqual(writes[0].args[0],writes[1].args[0]);
  const foreign = fixture({ list: async () => ({ items: [row({ campaignId: "campaign-B" })],total: 1,page: 1,pageSize: 20 }) },{ campaignId: "campaign-A" });
  await foreign.controller.start(); assert.equal(foreign.controller.getSnapshot().loaded,false); assert.deepEqual(foreign.controller.getSnapshot().page.items,[]);
});
