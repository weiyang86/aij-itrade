import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Node 24 strips the original TS itself; no install, borrowed loader or React substitute.
registerHooks({ resolve(specifier, context, next) {
  if (specifier.startsWith(".") && !/\.[a-z]+$/u.test(specifier)) return next(`${specifier}.ts`, context);
  return next(specifier, context);
} });
const { createCommunicationController, filterLoadedLeads, noteInputError } = await import("./state.ts");
const { createLeadApi } = await import("../leads/api.ts");
const { SideEffectFence } = await import("../../_host/side-effect-fence.ts");

const stamp = "2026-12-02T00:00:00Z";
const lead = (patch = {}) => ({ id: "lead-A", enterpriseId: "enterprise-A", publicationId: "publication-A", campaignId: "campaign-A", sourceRecordId: "task-A",
  contactName: "Synthetic Contact", email: "synthetic@example.invalid", company: "合成企业", phone: "000000", message: "询问交期\nManual inquiry",
  consent: true, consentAt: stamp, status: "new", note: "", revision: 1, synthetic: true, createdAt: stamp, updatedAt: stamp, ...patch });
const detail = (patch = {}, changes) => {
  const row = lead(patch);
  return { lead: row, changes: changes ?? Array.from({ length: Math.min(100, row.revision - 1) }, (_, i) => ({ revision: row.revision - i,
    status: row.status, note: row.note, actorMemberId: "member-A", createdAt: stamp })) };
};
const page = (items = [lead()], total = items.length, number = 1) => ({ items, total, page: number, pageSize: 20 });
const permissions = { view: true, operate: true, export: true };
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
function fixture(overrides = {}, permissionPatch = {}) {
  const calls = [], methods = { list: async (_enterprise, number) => page([lead()], 1, number), detail: async () => detail(),
    update: async (_id, body) => detail({ revision: body.expectedRevision + 1, status: body.status, note: body.note.trim().replace(/\r\n?/g, "\n") }),
    export: async () => { throw new Error("Export must remain on original lead page"); }, ...overrides };
  const api = Object.fromEntries(Object.entries(methods).map(([name, fn]) => [name, (...args) => { calls.push({ name, args }); return fn(...args); }]));
  const controller = createCommunicationController({ api, enterpriseId: "enterprise-A", permissions: { ...permissions, ...permissionPatch } });
  return { api, calls, controller };
}

test("first nonempty load opens an actual first inquiry through original enterprise-scoped detail", async () => {
  const f = fixture(); assert.equal(f.controller.getSnapshot().loaded, false); await f.controller.start();
  assert.deepEqual(f.calls.map(c => c.name), ["list", "detail"]);
  assert.deepEqual(f.calls[0].args.slice(0, 3), ["enterprise-A", 1, undefined]);
  assert.deepEqual(f.calls[1].args.slice(0, 2), ["enterprise-A", "lead-A"]);
  assert.equal(f.controller.getSnapshot().detail.lead.message, "询问交期\nManual inquiry");
  assert.deepEqual(f.controller.getSnapshot().detail.changes, []);
});

test("true empty and failed first load do not invent details; list can retry", async () => {
  const empty = fixture({ list: async () => page([]) }); await empty.controller.start();
  assert.equal(empty.controller.getSnapshot().loaded, true); assert.equal(empty.controller.getSnapshot().detail, null);
  assert.deepEqual(empty.calls.map(c => c.name), ["list"]);
  let fail = true;
  const failed = fixture({ list: async () => { if (fail) throw { status: 503 }; return page(); } }); await failed.controller.start();
  assert.equal(failed.controller.getSnapshot().loaded, false); assert.match(failed.controller.getSnapshot().error, /请求未完成/);
  fail = false; await failed.controller.list(); await failed.controller.open("lead-A");
  assert.equal(failed.controller.getSnapshot().detail.lead.id, "lead-A");
});

test("server paging/status remain original; local search never changes the server total or creates a search API", async () => {
  const f = fixture({ list: async (_enterprise, number, status) => page([lead({ status: status ?? "new" })], 45, number) });
  await f.controller.start(); await f.controller.list(2, "qualified");
  assert.deepEqual(f.calls.at(-1).args.slice(0, 3), ["enterprise-A", 2, "qualified"]);
  const loaded = f.controller.getSnapshot().page;
  assert.equal(loaded.total, 45); assert.equal(loaded.page, 2);
  assert.equal(filterLoadedLeads(loaded, "manual").length, 1); assert.equal(filterLoadedLeads(loaded, "不存在").length, 0);
  assert.equal(filterLoadedLeads(loaded, "SYNTHETIC@EXAMPLE.INVALID").length, 1); assert.equal(loaded.total, 45);
});

test("plain manual draft saves exact CAS on original lead, without changing new to contacted", async () => {
  const f = fixture(); await f.controller.start(); f.controller.edit("note", "手工英文草稿\nPlease confirm the delivery date."); await f.controller.save();
  const call = f.calls.find(c => c.name === "update");
  assert.deepEqual(call.args.slice(0, 2), ["lead-A", { enterpriseId: "enterprise-A", expectedRevision: 1, status: "new", note: "手工英文草稿\nPlease confirm the delivery date." }]);
  const s = f.controller.getSnapshot(); assert.equal(s.detail.lead.revision, 2); assert.equal(s.detail.lead.status, "new");
  assert.equal(s.dirty, false); assert.match(s.notice, /跟进已保存/); assert.ok(!("export" in f.controller));
  assert.equal(f.calls.filter(c => c.name === "export").length, 0);
});

test("status only changes after explicit choice; immutable history keeps the prior note/version", async () => {
  const prior = { revision: 2, status: "new", note: "上一份草稿", actorMemberId: "member-A", createdAt: stamp };
  const f = fixture({ detail: async () => detail({ revision: 2, note: prior.note }, [prior]),
    update: async (_id, body) => detail({ revision: 3, status: body.status, note: body.note }, [{ ...prior, revision: 3, status: body.status, note: body.note }, prior]) });
  await f.controller.start(); f.controller.edit("status", "contacted"); f.controller.edit("note", "已人工电话沟通，待报价"); await f.controller.save();
  assert.equal(f.calls.find(c => c.name === "update").args[1].status, "contacted");
  const history = f.controller.getSnapshot().detail.changes; assert.equal(history[0].revision, 3); assert.deepEqual(history[1], prior);
});

test("2000 character owner bound and hidden-control rules prevent invalid writes", async () => {
  const f = fixture(); await f.controller.start();
  for (const note of ["a".repeat(2001), "<script>", "hidden\u0000value"]) {
    assert.ok(noteInputError(note)); f.controller.edit("note", note); await f.controller.save();
  }
  assert.equal(f.calls.filter(c => c.name === "update").length, 0);
  assert.equal(noteInputError("a".repeat(2000)), null); assert.equal(noteInputError("多行\nplain text & quotation \"safe\""), null);
  f.controller.edit("note", "a".repeat(2000)); await f.controller.save(); assert.equal(f.calls.filter(c => c.name === "update").length, 1);
});

test("409 retains exact unsaved text/status and requires a reread before another CAS", async () => {
  let stale = true, revision = 1;
  const f = fixture({ detail: async () => detail({ revision }), update: async (_id, body) => {
    if (stale) throw { status: 409, correlationId: "cid-conflict" }; return detail({ revision: body.expectedRevision + 1, status: body.status, note: body.note });
  } });
  await f.controller.start(); f.controller.edit("note", "尚未保存的沟通草稿"); f.controller.edit("status", "qualified"); await f.controller.save();
  const conflict = f.controller.getSnapshot(); assert.equal(conflict.conflict, true); assert.equal(conflict.editor.note, "尚未保存的沟通草稿");
  assert.match(conflict.error, /cid-conflict/); await f.controller.save(); assert.equal(f.calls.filter(c => c.name === "update").length, 1);
  revision = 2; stale = false; await f.controller.reload();
  assert.equal(f.controller.getSnapshot().editor.status, "qualified"); assert.equal(f.controller.getSnapshot().editor.note, "尚未保存的沟通草稿");
  await f.controller.save(); assert.equal(f.calls.filter(c => c.name === "update").at(-1).args[1].expectedRevision, 2);
});

test("duplicate save, read and selection clicks cannot cause parallel requests or edit pending input", async () => {
  const wait = deferred(), f = fixture({ update: () => wait.promise }); await f.controller.start(); f.controller.edit("note", "Exact draft");
  const saving = f.controller.save(); await f.controller.save(); await f.controller.list(2); await f.controller.open("lead-B");
  f.controller.edit("note", "Should not replace pending draft"); assert.equal(f.calls.filter(c => c.name === "update").length, 1);
  assert.equal(f.controller.getSnapshot().editor.note, "Exact draft"); wait.resolve(detail({ revision: 2, note: "Exact draft" })); await saving;
  assert.equal(f.controller.getSnapshot().pending, null);
});

test("uncertain save retains the draft and rereads server truth instead of repeating the write", async () => {
  let current = detail();
  const f = fixture({ detail: async () => current, update: async (_id, body) => { current = detail({ revision: 2, note: body.note }); throw { status: 503 }; } });
  await f.controller.start(); f.controller.edit("note", "Saved but receipt lost"); await f.controller.save();
  assert.equal(f.controller.getSnapshot().conflict, true); assert.equal(f.controller.getSnapshot().editor.note, "Saved but receipt lost");
  await f.controller.save(); assert.equal(f.calls.filter(c => c.name === "update").length, 1);
  await f.controller.reload(); assert.equal(f.controller.getSnapshot().dirty, false); assert.equal(f.controller.getSnapshot().detail.lead.revision, 2);
  await f.controller.save(); assert.equal(f.calls.filter(c => c.name === "update").length, 1);
});

test("dirty selection and result-scope guards retain text until explicit discard; discard performs no write", async () => {
  const f = fixture(); await f.controller.start(); f.controller.edit("note", "不要丢失"); f.controller.edit("status", "closed");
  const before = f.calls.length; await f.controller.open("lead-B"); await f.controller.list(2, "contacted");
  assert.equal(f.calls.length, before); assert.equal(f.controller.getSnapshot().editor.note, "不要丢失"); assert.equal(f.controller.getSnapshot().dirty, true);
  f.controller.discard(); assert.deepEqual(f.controller.getSnapshot().editor, { status: "new", note: "" }); assert.equal(f.controller.getSnapshot().dirty, false);
  assert.equal(f.calls.length, before); await f.controller.list(2); assert.equal(f.calls.length, before + 1);
});

test("readonly permits true reads, view denial prevents all reads/writes, export stays separate", async () => {
  const readonly = fixture({}, { operate: false }); await readonly.controller.start(); readonly.controller.edit("note", "Denied"); await readonly.controller.save();
  assert.equal(readonly.controller.getSnapshot().editor.note, ""); assert.equal(readonly.calls.filter(c => c.name === "update").length, 0);
  const denied = fixture({}, { view: false }); await denied.controller.start(); await denied.controller.open("lead-A"); await denied.controller.list();
  assert.equal(denied.calls.length, 0); assert.equal(denied.controller.getSnapshot().detail, null);
});

test("current 401/403 clear private data and disallow retry until a newly authorized controller", async () => {
  for (const status of [401, 403]) {
    const f = fixture({ update: async () => { throw { status }; } }); await f.controller.start(); f.controller.edit("note", "Draft"); await f.controller.save();
    assert.equal(f.controller.getSnapshot().detail, null); assert.deepEqual(f.controller.getSnapshot().page.items, []);
    assert.equal(f.controller.getSnapshot().editor.note, ""); const count = f.calls.length;
    await f.controller.list(); await f.controller.reload(); await f.controller.save(); assert.equal(f.calls.length, count);
  }
});

test("identity/enterprise disposal aborts outstanding reads and never opens a late first inquiry", async () => {
  for (const fail of [false, true]) {
    const wait = deferred(), f = fixture({ list: () => wait.promise }); const loading = f.controller.start(); f.controller.dispose();
    assert.equal(f.calls[0].args[3].aborted, true);
    if (fail) wait.reject({ status: 403 }); else wait.resolve(page()); await loading;
    assert.equal(f.calls.length, 1); assert.equal(f.controller.getSnapshot().loaded, false); assert.equal(f.controller.getSnapshot().detail, null);
  }
  const wait = deferred(), entered = deferred(), f = fixture({ detail: () => { entered.resolve(); return wait.promise; } }); const loading = f.controller.start();
  await entered.promise; f.controller.dispose(); assert.equal(f.calls.find(c => c.name === "detail").args[2].aborted, true);
  wait.resolve(detail()); await loading; assert.equal(f.controller.getSnapshot().detail, null);
});

test("disposed save cannot restore draft, contacts or notices after identity/enterprise reset", async () => {
  const wait = deferred(), f = fixture({ update: () => wait.promise }); await f.controller.start(); f.controller.edit("note", "Old identity draft");
  const saving = f.controller.save(); f.controller.dispose(); assert.equal(f.calls.find(c => c.name === "update").args[2].aborted, true);
  wait.resolve(detail({ revision: 2, note: "Old identity draft" })); await saving;
  assert.equal(f.controller.getSnapshot().detail, null); assert.equal(f.controller.getSnapshot().editor.note, ""); assert.equal(f.controller.getSnapshot().notice, null);
});

test("Strict Mode stop/start discards previous lifecycle response without blocking the fresh one", async () => {
  const old = deferred(); let count = 0;
  const f = fixture({ list: async () => ++count === 1 ? old.promise : page() });
  const first = f.controller.start(); f.controller.dispose(); await f.controller.start(); old.resolve(page([lead({ id: "old-lead" })])); await first;
  assert.equal(f.controller.getSnapshot().detail.lead.id, "lead-A"); assert.equal(f.calls.filter(c => c.name === "detail").length, 1);
});

test("foreign enterprise, invalid history and detail errors do not become displayed inquiry data", async () => {
  for (const value of [detail({ enterpriseId: "foreign-enterprise" }), detail({ revision: 3 }, []), detail({ id: "foreign-lead" })]) {
    const f = fixture({ detail: async () => value }); await f.controller.start(); assert.equal(f.controller.getSnapshot().detail, null); assert.ok(f.controller.getSnapshot().error);
  }
  const f = fixture({ detail: async () => { throw { status: 404 }; } }); await f.controller.start(); assert.equal(f.controller.getSnapshot().detail, null);
  assert.match(f.controller.getSnapshot().error, /当前不可用/);
});

test("presentation uses original API producer and immutable envelope; exact PATCH body remains owner-controlled", async () => {
  const fence = new SideEffectFence(); fence.activate(); const calls = [];
  const api = createLeadApi(async (path, init = {}) => { calls.push({ path, init });
    if (init.method === "PATCH") { const body = JSON.parse(init.body); return detail({ revision: 2, status: body.status, note: body.note }); }
    return path.includes("/lead-A?") ? detail() : page();
  }, fence);
  const c = createCommunicationController({ api, enterpriseId: "enterprise-A", permissions }); await c.start(); c.edit("note", "Manual draft"); await c.save();
  assert.deepEqual(calls.map(call => call.path), ["/client/plugins/ai-itrade/leads?enterpriseId=enterprise-A&page=1&pageSize=20", "/client/plugins/ai-itrade/leads/lead-A?enterpriseId=enterprise-A", "/client/plugins/ai-itrade/leads/lead-A"]);
  assert.deepEqual(JSON.parse(calls[2].init.body), { enterpriseId: "enterprise-A", expectedRevision: 1, status: "new", note: "Manual draft" });
  assert.equal(calls[2].init.method, "PATCH"); assert.ok(calls[2].init.signal instanceof AbortSignal); assert.ok(calls[2].init.headers.get("X-Correlation-Id"));
});

test("component scope has no independent transport, contacts store, fake receipts or untrusted HTML/links", async () => {
  const source = await readFile(new URL("./panel.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(source, /dangerouslySetInnerHTML|localStorage|fetch\(|console\.|mailto:|https?:\/\//u);
  for (const text of ["WhatsApp · 未配置", "邮件渠道 · 未配置", "访客询盘", "跟进记录", "本页筛选", "sourceRecordId", "props.onOpenSource?.(lead)", "tabIndex={-1}", "maxLength={2000}"])
    assert.ok(source.includes(text), text);
  assert.doesNotMatch(source, /已发送|已投递|已读|在线客户|自动翻译完成/u);
  assert.ok(source.includes("JSON.stringify([props.sessionKey, props.enterprise.id])"));
  const css = await readFile(new URL("./styles.module.css", import.meta.url), "utf8"); assert.match(css, /max-width: 760px/u); assert.match(css, /grid-template-columns: minmax\(0, 1fr\)/u);
});
