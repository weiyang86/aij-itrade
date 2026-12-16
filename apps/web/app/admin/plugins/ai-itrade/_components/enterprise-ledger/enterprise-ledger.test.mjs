import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx", experimentalDecorators: true, emitDecoratorMetadata: true } });
require("reflect-metadata");
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
// Render the original Foundation PageHeading, without building or substituting its implementation.
const uiSource = readFileSync(new URL("../../../../../../../../packages/ui/src/index.ts", import.meta.url), "utf8");
const uiModule = { exports: {} };
new Function("require", "module", "exports", require("typescript").transpileModule(uiSource, { compilerOptions: { module: 1 } }).outputText)(require, uiModule, uiModule.exports);
const Module = require("node:module"), load = Module._load;
let EnterpriseLedger, EnterpriseLedgerView;
try {
  Module._load = function (name, ...args) { return name === "@aij/ui" ? uiModule.exports : load.call(this, name, ...args); };
  ({ EnterpriseLedger, EnterpriseLedgerView } = require("./enterprise-ledger.tsx"));
} finally { Module._load = load; }
const React = require("react"), { renderToStaticMarkup } = require("react-dom/server");
const { createEnterpriseLedgerStore } = require("./state.ts");
const { enterpriseItem, memberItem, pageResult, safeHref } = require("./validate.ts");
const { EnterpriseLedgerService } = require("../../../../../../../../apps/api/src/plugins/ai-itrade/enterprise-ledger/enterprise-ledger.service.ts");
const contractsModule = { exports: {} };
const contractsSource = readFileSync(new URL("../../../../../../../../packages/contracts/src/index.ts", import.meta.url), "utf8")
  .replace(/^export (?:type )?\* from .*$/gm, "");
new Function("require", "module", "exports", require("typescript").transpileModule(contractsSource, { compilerOptions: { module: 1 } }).outputText)(require, contractsModule, contractsModule.exports);
let TransformInterceptor;
try {
  Module._load = function (name, ...args) { return name === "@aij/contracts" ? contractsModule.exports : load.call(this, name, ...args); };
  ({ TransformInterceptor } = require("../../../../../../../../apps/api/src/common/interceptors/transform.interceptor.ts"));
} finally { Module._load = load; }
const { lastValueFrom, of } = require("rxjs");
const tick = () => new Promise(resolve => setImmediate(resolve));
const time = "2026-11-30T00:00:00.000Z";
const enterprise = (id = "enterprise-A") => ({ id, projectId: "project-A", workspaceId: "workspace-" + id, code: id, name: "授权企业" + id,
  workspaceName: "原组织", synthetic: true, status: "active", currentMemberCount: 2, canExport: false, createdAt: time, updatedAt: time });
const member = (id = "member-A", status = "active") => ({ memberId: id, displayName: "成员", accountCode: id, accountStatus: status,
  membershipStatus: "active", synthetic: null, joinedAt: time, accountCreatedAt: time, lastLoginAt: null });
const page = (items = [], current = 1, total = items.length) => ({ items, total, page: current, pageSize: 20 });
function deferred() { let resolve, reject; const promise = new Promise((yes, no) => { resolve = yes; reject = no; }); return { promise, resolve, reject }; }
function fixture(handler, allowed = true) {
  const calls = [];
  const request = async (...args) => {
    calls.push(args); const [path] = args, custom = handler?.(...args); if (custom !== undefined) return custom;
    if (path.includes("/directory")) return page([enterprise(), enterprise("enterprise-B")], Number(new URL(path, "http://test").searchParams.get("page")));
    if (path.includes("/members")) return page([member(), member("member-B", "disabled")], Number(new URL(path, "http://test").searchParams.get("page")));
    return enterprise(path.split("/").at(-1));
  };
  return { store: createEnterpriseLedgerStore(request, allowed), request, calls, allowed };
}
const html = (f, links) => renderToStaticMarkup(React.createElement(EnterpriseLedgerView, { state: f.store.getSnapshot(), store: f.store, allowed: f.allowed, links }));

test("original request paths, explicit enterprise selection, page size and read-only adapter", async () => {
  const f = fixture(); await f.store.start(); assert.equal(f.calls.length, 1); await f.store.choose("enterprise-A"); await f.store.choose("enterprise-A", 2);
  assert.deepEqual(f.calls.map(call => call[0]), [
    "/admin/plugins/ai-itrade/enterprise-ledger/directory?page=1&pageSize=20",
    "/admin/plugins/ai-itrade/enterprise-ledger/enterprises/enterprise-A",
    "/admin/plugins/ai-itrade/enterprise-ledger/enterprises/enterprise-A/members?page=1&pageSize=20",
    "/admin/plugins/ai-itrade/enterprise-ledger/enterprises/enterprise-A",
    "/admin/plugins/ai-itrade/enterprise-ledger/enterprises/enterprise-A/members?page=2&pageSize=20",
  ]);
  assert.ok(f.calls.every(call => call.length === 1));
  assert.ok(!Object.hasOwn(f.store, "export") && !Object.hasOwn(f.store, "download") && !Object.hasOwn(f.store, "save"));
});
test("actual producer DTO -> JSON serializer -> client validator roundtrip covers directory, detail, disabled accounts, null dates and empty pages", async () => {
  let reply;
  const scope = { tx: { $queryRaw: async () => reply }, projectId: "project-A", workspaceIds: ["workspace-enterprise-A"], workspaceId: "workspace-enterprise-A", enterpriseId: "enterprise-A", actorSysUserId: "sys-admin", correlationId: "cid-A" };
  const service = new EnterpriseLedgerService({ directory: (_req, operation) => operation(scope), run: (_req, _selection, operation) => operation(scope) });
  const serialize = async value => {
    const envelope = JSON.parse(JSON.stringify(await lastValueFrom(new TransformInterceptor().intercept({}, { handle: () => of(value) }))));
    assert.equal(envelope.success, true); assert.equal(envelope.message, "ok");
    return envelope.data; // Same original envelope unwrapping as useAdmin.request.
  };
  const sourceEnterprise = { ...enterprise(), createdAt: new Date(time), updatedAt: new Date(time), passwordHash: "SECRET" };
  reply = [{ total: 1, items: [sourceEnterprise] }];
  const directory = await serialize(await service.directory({}, {}));
  assert.deepEqual(pageResult(directory, 1, enterpriseItem), directory); assert.ok(!JSON.stringify(directory).includes("SECRET"));
  reply = [sourceEnterprise];
  const detail = await serialize(await service.enterprise({}, "enterprise-A", {})); assert.deepEqual(enterpriseItem(detail), detail);
  reply = [{ total: 21, items: [{ ...member("member-last", "disabled"), joinedAt: new Date(time), accountCreatedAt: new Date(time), email: "SECRET", mobile: "SECRET", passwordHash: "SECRET" }] }];
  const members = await serialize(await service.members({}, "enterprise-A", { page: "2" }));
  assert.deepEqual(pageResult(members, 2, memberItem), members); assert.equal(members.items[0].lastLoginAt, null); assert.equal(members.items[0].synthetic, null);
  assert.equal(members.items[0].accountStatus, "disabled"); assert.ok(!JSON.stringify(members).includes("SECRET"));
  reply = [{ total: 0, items: [] }];
  assert.deepEqual(pageResult(await serialize(await service.members({}, "enterprise-A", {})), 1, memberItem), page([]));
});
test("client validators reject sensitive extras, spoofed export/synthetic claims, wrong page and incomplete DTOs", () => {
  for (const row of [{ ...enterprise(), canExport: true }, { ...enterprise(), email: "SECRET" }, { ...enterprise(), createdAt: "bad" }, { id: "A" }]) assert.throws(() => enterpriseItem(row));
  for (const row of [{ ...member(), token: "SECRET" }, { ...member(), synthetic: true }, { ...member(), membershipStatus: "removed" }, { ...member(), accountCode: "someone@example.test" }]) assert.throws(() => memberItem(row));
  for (const result of [{ ...page([]), pageSize: 100 }, { ...page([]), page: 2 }, { ...page([]), total: "0" }, { ...page([]), total: 0, items: [member()] }, { ...page([]), count: 5 }]) assert.throws(() => pageResult(result, 1, memberItem));
});
test("directory loading, true empty, detail empty and failure remain distinct", async () => {
  const wait = deferred(), f = fixture(() => wait.promise);
  const pending = f.store.start(); assert.match(html(f), /正在验证授权企业/); wait.resolve(page([])); await pending;
  assert.match(html(f), /暂无明确授权的企业/); assert.equal(f.calls.length, 1);
  const empty = fixture(path => path.includes("/members") ? page([]) : undefined); await empty.store.start(); await empty.store.choose("enterprise-A");
  assert.match(html(empty), /当前企业暂无有效成员关联/);
  const bad = fixture(async () => { throw { status: 503, message: "SECRET" }; }); await bad.store.start();
  assert.match(html(bad), /读取失败/); assert.ok(!html(bad).includes("SECRET")); assert.equal(bad.store.getSnapshot().directory, null);
});
test("switching enterprise drops old detail/member responses and clears all navigation immediately", async () => {
  for (const phase of ["detail", "members"]) {
    const wait = deferred(); let hold = false;
    const f = fixture(path => hold && path.includes("/enterprise-A") && (phase === "members" ? path.includes("/members") : !path.includes("/members")) ? wait.promise : undefined);
    await f.store.start(); hold = true; const old = f.store.choose("enterprise-A"); await tick();
    const next = f.store.choose("enterprise-B"); assert.equal(f.store.getSnapshot().enterprise, null);
    wait.resolve(phase === "detail" ? enterprise() : page([member("OLD")])); await Promise.all([old, next]);
    assert.equal(f.store.getSnapshot().enterprise.id, "enterprise-B"); assert.ok(!JSON.stringify(f.store.getSnapshot()).includes("OLD"));
  }
});
test("refresh, page changes and closing a selection discard stale responses; latest page wins", async () => {
  const wait = deferred(); let hold = false;
  const f = fixture(path => hold && path.includes("/members?page=2") ? wait.promise : undefined);
  await f.store.start(); await f.store.choose("enterprise-A"); hold = true;
  const old = f.store.choose("enterprise-A", 2); await tick(); await f.store.choose("enterprise-A", 3);
  wait.resolve(page([member("OLD")], 2)); await old;
  assert.equal(f.store.getSnapshot().members.page, 3); assert.ok(!JSON.stringify(f.store.getSnapshot()).includes("OLD"));
  const detailWait = deferred(), g = fixture(path => path.includes("/enterprise-A") ? detailWait.promise : undefined);
  await g.store.start(); const pending = g.store.choose("enterprise-A"); g.store.close(); detailWait.resolve(enterprise()); await pending;
  assert.equal(g.store.getSnapshot().enterprise, null);
  const refreshWait = deferred(), h = fixture(path => path.includes("/members") ? refreshWait.promise : undefined);
  await h.store.start(); const reading = h.store.choose("enterprise-A"); await tick(); await h.store.directory(); refreshWait.resolve(page([member("OLD")])); await reading;
  assert.equal(h.store.getSnapshot().members, null); assert.equal(h.store.getSnapshot().enterpriseId, "");
});
test("session/permission identity remounts synchronously, disposal rejects old requests and no permission makes zero requests", async () => {
  const wait = deferred(), f = fixture(() => wait.promise), pending = f.store.start(); f.store.dispose(); wait.resolve(page([enterprise()])); await pending;
  assert.equal(f.store.getSnapshot().directory, null);
  const a = EnterpriseLedger({ request: f.request, identityKey: "sys:session-A:permissions-A", allowed: true });
  const b = EnterpriseLedger({ request: f.request, identityKey: "sys:session-B:permissions-B", allowed: true }); assert.notEqual(a.key, b.key);
  const denied = fixture(undefined, false); await denied.store.start(); await denied.store.choose("enterprise-A");
  assert.equal(denied.calls.length, 0); assert.match(html(denied), /没有企业服务台账权限/);
});
test("401/403/404, wrong selected enterprise and malformed responses clear sensitive data and host links", async () => {
  for (const status of [401, 403, 404, 503]) {
    let fail = false; const f = fixture(path => fail && path.includes("/members") ? Promise.reject({ status, message: "SECRET" }) : undefined);
    await f.store.start(); await f.store.choose("enterprise-A"); fail = true; await f.store.choose("enterprise-A");
    assert.equal(f.store.getSnapshot().directory, null); assert.equal(f.store.getSnapshot().enterprise, null); assert.equal(f.store.getSnapshot().members, null);
    assert.ok(!html(f).includes("SECRET") && !html(f).includes("href="));
  }
  const mismatch = fixture(path => path.endsWith("enterprise-A") ? enterprise("enterprise-B") : undefined);
  await mismatch.store.start(); await mismatch.store.choose("enterprise-A"); assert.equal(mismatch.store.getSnapshot().members, null);
  assert.equal(mismatch.calls.filter(call => call[0].includes("/members")).length, 0);
});
test("request closure refresh preserves state and uses the latest original Admin request", async () => {
  const f = fixture(); await f.store.start(); await f.store.choose("enterprise-A"); const calls = [];
  f.store.setRequest(async path => { calls.push(path); return path.includes("/members") ? page([]) : enterprise(); });
  await f.store.choose("enterprise-A"); assert.equal(calls.length, 2); assert.equal(f.store.getSnapshot().enterprise.id, "enterprise-A");
});
test("host permission links are optional, local and selection scoped; export remains unavailable with no download control", async () => {
  const f = fixture(); await f.store.start(); await f.store.choose("enterprise-A");
  assert.ok(!html(f).includes("href=")); assert.match(html(f), /导出未开放/); assert.match(html(f), /账号数据来源未核验/);
  const markup = html(f, ({ enterpriseId, memberId }) => ({ accountHref: memberId ? `/admin/clients?memberId=${memberId}` : null,
    marketingHref: `/admin/plugins/ai-itrade/records/marketing?enterpriseId=${enterpriseId}`, tradeHref: null, auditHref: null }));
  assert.match(markup, /href="\/admin\/clients\?memberId=member-A"/); assert.match(markup, /正常/); assert.match(markup, /停用/); assert.match(markup, /有效关联/);
  assert.ok(!markup.includes("download=") && !markup.includes(">贸易台账<") && !markup.includes(">原审计台账<"));
  for (const href of ["javascript:alert(1)", "//other.example", "/\\other.example", "/a\nsecret", "https://other.example"]) assert.equal(safeHref(href), null);
});
test("long identifiers, unsafe display names and responsive table constraints preserve original semantics", async () => {
  const longId = "member-" + "x".repeat(120);
  const f = fixture(path => path.includes("/members") ? page([{ ...member(longId), displayName: "<script>SECRET</script>" }]) : undefined);
  await f.store.start(); await f.store.choose("enterprise-A"); const markup = html(f);
  assert.ok(markup.includes(longId)); assert.ok(markup.includes("&lt;script&gt;SECRET&lt;/script&gt;") && !markup.includes("<script>"));
  assert.match(markup, /<button/); assert.match(markup, /aria-label="授权企业目录"/); assert.match(markup, /disabled=""/);
  const css = readFileSync(new URL("./enterprise-ledger.module.css", import.meta.url), "utf8");
  assert.match(css, /min-width: 0/); assert.match(css, /overflow-wrap: anywhere/); assert.match(css, /max-width: 600px/);
});
