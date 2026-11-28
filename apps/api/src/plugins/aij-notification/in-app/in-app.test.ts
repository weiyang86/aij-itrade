import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { ConflictException, ForbiddenException, NotFoundException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { ClientClaims, ClientRequest } from "../../../client-auth/client-auth.security";
import { ClientAuthGuard } from "../../../client-auth/client-auth.guard";
import type { NotificationDeliveryContext } from "../notification-provider";
import { NotificationProviderRegistry } from "../notification-provider";
import { IN_APP_TASK_NOTICE } from "./in-app.contract";
import type { InAppAccessPort, InAppAuditEvent, InAppAuditPort, InAppDatabase, InAppMessage, InAppScope, InAppTransaction } from "./in-app.contract";
import { InAppNotificationProvider } from "./in-app-notification-provider";
import { InAppInboxService } from "./in-app-inbox.service";
import { InAppInboxController } from "./in-app-inbox.controller";
import { SqlInAppStore } from "./in-app.store";
import type { InAppStore } from "./in-app.store";
import { emptyInAppDto, inAppId, parseInAppQuery } from "./in-app.validation";

const id = "a6540980-87db-4d02-89a7-d16d5ac37755";
const claims: ClientClaims = { sub: "member-A", sessionId: "session-A", tokenVersion: 3 };
const context = (changes: Partial<NotificationDeliveryContext> = {}): NotificationDeliveryContext => ({
  projectId: "project-A", recipientId: claims.sub, messageId: "task:synthetic", idempotencyKey: "notification:event-A",
  attemptNo: 1, contentType: "text", correlationId: "correlation:synthetic", ...IN_APP_TASK_NOTICE, ...changes
});

/** Transaction substitute only; no database / original identity integration claims. */
function fixture() {
  let rows: { scope: InAppScope; context: NotificationDeliveryContext; message: InAppMessage }[] = [];
  let audits: InAppAuditEvent[] = [];
  const calls: string[] = [];
  let project = "project-A", recipientAllowed = true, clientAllowed = true, finalAllowed = true, auditAllowed = true;
  let afterAudit: (() => void) | undefined;
  const tx = {} as InAppTransaction;
  const db: InAppDatabase = { async $transaction(work) {
    const before = structuredClone(rows), beforeAudit = structuredClone(audits);
    try { return await work(tx); } catch (e) { rows = before; audits = beforeAudit; throw e; }
  } };
  const access: InAppAccessPort = {
    async project(given, expected) { assert.equal(given, tx); calls.push("project"); if (expected && expected !== project) throw new ForbiddenException(); return project; },
    async recipient(given, scope) { assert.equal(given, tx); calls.push("recipient"); if (!recipientAllowed || scope.recipientId !== claims.sub) throw new NotFoundException(); },
    async client(given, c) { assert.equal(given, tx); assert.deepEqual(c, claims); calls.push("client"); if (!clientAllowed) throw new UnauthorizedException(); return { projectId: project, recipientId: c.sub }; },
    async recheckClient(given, c, scope) { assert.equal(given, tx); assert.deepEqual(c, claims); calls.push("final"); if (!finalAllowed || !clientAllowed || scope.projectId !== project) throw new UnauthorizedException(); }
  };
  const audit: InAppAuditPort = { async record(given, event) { assert.equal(given, tx); calls.push("audit"); if (!auditAllowed) throw Error("sensitive-body-token"); audits.push(event); afterAudit?.(); } };
  const visible = (scope: InAppScope, key: string) => rows.find(row => row.message.id === key && row.scope.projectId === scope.projectId && row.scope.recipientId === scope.recipientId);
  const store: InAppStore = {
    async put(given, c) {
      assert.equal(given, tx); calls.push("put");
      const existing = rows.find(r => r.scope.projectId === c.projectId && r.context.idempotencyKey === c.idempotencyKey);
      if (existing) {
        for (const k of ["recipientId", "messageId", "title", "body"] as const) if (existing.context[k] !== c[k]) throw new ConflictException();
        return { id: existing.message.id, created: false };
      }
      rows.push({ scope: { projectId: c.projectId, recipientId: c.recipientId }, context: c,
        message: { id, title: c.title, body: c.body, createdAt: new Date("2026-11-28T00:00:00.000Z"), readAt: null } });
      return { id, created: true };
    },
    async list(given, scope, q) {
      assert.equal(given, tx); calls.push("list");
      const items = rows.filter(r => r.scope.projectId === scope.projectId && r.scope.recipientId === scope.recipientId &&
        (q.filter === "all" || (q.filter === "read") === (r.message.readAt !== null)))
        .map(r => ({ id: r.message.id, title: r.message.title, createdAt: r.message.createdAt, readAt: r.message.readAt }));
      return { items: items.slice((q.page - 1) * q.pageSize, q.page * q.pageSize), total: items.length, page: q.page, pageSize: q.pageSize };
    },
    async get(given, scope, key) { assert.equal(given, tx); calls.push("get"); const r = visible(scope, key); if (!r) throw new NotFoundException(); return r.message; },
    async markRead(given, scope, key) {
      assert.equal(given, tx); calls.push("mark"); const r = visible(scope, key); if (!r) throw new NotFoundException();
      const changed = r.message.readAt === null;
      r.message = { ...r.message, readAt: r.message.readAt ?? new Date() };
      return { id: key, readAt: r.message.readAt!, changed };
    }
  };
  return { provider: new InAppNotificationProvider(db, access, audit, store), inbox: new InAppInboxService(db, access, audit, store),
    calls, rows: () => rows, audits: () => audits, project: (p: string) => { project = p; },
    recipientAllowed: (a: boolean) => { recipientAllowed = a; }, clientAllowed: (a: boolean) => { clientAllowed = a; },
    finalAllowed: (a: boolean) => { finalAllowed = a; }, auditAllowed: (a: boolean) => { auditAllowed = a; },
    afterAudit: (fn: () => void) => { afterAudit = fn; } };
}

test("original registry accepts in_app provider flags without external secret requirement", () => {
  const f = fixture(); const registry = new NotificationProviderRegistry([f.provider]);
  assert.equal(registry.get("in_app"), f.provider); assert.equal(f.provider.requiresSecretRef, false);
});
test("original delivery context produces a UUID receipt; retries preserve row/readAt and one delivery audit", async () => {
  const f = fixture(); const first = await f.provider.deliver(context());
  assert.deepEqual(first, { providerMessageId: id });
  const marked = await f.inbox.markRead(claims, id);
  assert.deepEqual(await f.provider.deliver(context({ attemptNo: 2 })), first);
  assert.equal(f.rows().length, 1); assert.equal(f.rows()[0].message.readAt, marked.readAt);
  assert.equal(f.audits().filter(a => a.action === "in_app_delivered").length, 1);
  assert.deepEqual(Object.keys(f.rows()[0].message).sort(), ["body", "createdAt", "id", "readAt", "title"]);
});
for (const change of [{ contentType: "html" }, { title: "private enterprise text" }, { body: "Bearer secret" },
  { recipientAddress: "member@example.test" }, { recipientId: "" }, { projectId: "" }, { messageId: "bad/key" },
  { attemptNo: 0 }, { attemptNo: 1.5 }, { idempotencyKey: "" }, { correlationId: "\nsecret" }]) {
  test(`provider rejects unsupported context ${Object.keys(change)[0]} before opening transaction`, async () => {
    const f = fixture(); await assert.rejects(f.provider.deliver(context(change as Partial<NotificationDeliveryContext>)), /IN_APP_DELIVERY_DENIED/);
    assert.deepEqual(f.calls, []); assert.equal(f.rows().length, 0);
  });
}
test("cross project / inactive recipient reject without content, even for an already delivered key", async () => {
  const f = fixture(); await f.provider.deliver(context());
  await assert.rejects(f.provider.deliver(context({ projectId: "project-B" })), /^Error: IN_APP_DELIVERY_UNAVAILABLE$/);
  f.recipientAllowed(false); await assert.rejects(f.provider.deliver(context({ attemptNo: 2 })), /IN_APP_DELIVERY_UNAVAILABLE/);
  assert.equal(f.rows().length, 1);
});
test("same key with a different message conflicts and never creates a second row", async () => {
  const f = fixture(); await f.provider.deliver(context());
  await assert.rejects(f.provider.deliver(context({ messageId: "other-task" })), /IN_APP_DELIVERY_UNAVAILABLE/);
  assert.equal(f.rows().length, 1);
});
test("delivery audit failure rolls insertion back and exposes only a fixed code", async () => {
  const f = fixture(); f.auditAllowed(false);
  await assert.rejects(f.provider.deliver(context()), /^Error: IN_APP_DELIVERY_UNAVAILABLE$/);
  assert.equal(f.rows().length, 0); assert.equal(f.audits().length, 0);
});
test("delivery recipient final fence rolls both insert and audit back", async () => {
  const f = fixture(); f.afterAudit(() => f.recipientAllowed(false));
  await assert.rejects(f.provider.deliver(context()), /IN_APP_DELIVERY_UNAVAILABLE/);
  assert.equal(f.rows().length, 0); assert.equal(f.audits().length, 0);
  assert.deepEqual(f.calls, ["project", "recipient", "put", "audit", "project", "recipient"]);
});
test("list/get/read audit then final auth fence; summary contains no body; markRead keeps first timestamp", async () => {
  const f = fixture(); await f.provider.deliver(context()); f.calls.length = 0;
  const page = await f.inbox.list(claims, {}, "correlation:test");
  assert.deepEqual(f.calls, ["client", "list", "audit", "final"]); assert.equal("body" in page.items[0], false);
  assert.equal((await f.inbox.get(claims, id)).body, IN_APP_TASK_NOTICE.body);
  const a = await f.inbox.markRead(claims, id), b = await f.inbox.markRead(claims, id);
  assert.equal(a.readAt, b.readAt); assert.deepEqual(f.audits().filter(e => e.action === "in_app_read").map(e => e.changed), [true, false]);
  assert.equal((await f.inbox.list(claims, { filter: "unread" })).total, 0);
  assert.equal((await f.inbox.list(claims, { filter: "read" })).total, 1);
  assert.equal(JSON.stringify(f.audits()).includes(IN_APP_TASK_NOTICE.body), false);
});
for (const action of ["get", "markRead"] as const) test(`${action} audit failure rejects without returning data / marking read`, async () => {
  const f = fixture(); await f.provider.deliver(context()); f.auditAllowed(false);
  await assert.rejects(f.inbox[action](claims, id), /Notification inbox unavailable/);
  assert.equal(f.rows()[0].message.readAt, null);
});
test("audit-after final session failure rolls read and its audit back", async () => {
  const f = fixture(); await f.provider.deliver(context()); const n = f.audits().length; f.finalAllowed(false);
  await assert.rejects(f.inbox.markRead(claims, id), /Invalid client session/);
  assert.equal(f.rows()[0].message.readAt, null); assert.equal(f.audits().length, n);
});
test("revoked / anonymous session is never restored; cross project uses scoped WHERE and returns no body", async () => {
  const f = fixture(); await f.provider.deliver(context()); f.clientAllowed(false);
  await assert.rejects(f.inbox.get(claims, id), /Invalid client session/);
  assert.throws(() => f.inbox.get(undefined as unknown as ClientClaims, id), /Invalid client session/);
  f.clientAllowed(true); f.project("project-B"); await assert.rejects(f.inbox.get(claims, id), /Notification not found/);
});
test("query DTO has strict bounds/defaults and forbids client scope or repeated keys", () => {
  assert.deepEqual(parseInAppQuery({}), { page: 1, pageSize: 20, filter: "all" });
  assert.deepEqual(parseInAppQuery({ page: "2", pageSize: "100", filter: "read" }), { page: 2, pageSize: 100, filter: "read" });
  for (const q of [null, [], { memberId: "member-A" }, { projectId: "project-A" }, { page: "0" }, { page: "01" },
    { page: "1e2" }, { page: 1 }, { page: ["1", "2"] }, { page: "100001" }, { pageSize: "101" }, { filter: "other" }]) assert.throws(() => parseInAppQuery(q));
  for (const body of [undefined, null, [], "", { readAt: "now" }, { memberId: "other" }]) assert.throws(() => emptyInAppDto(body));
  emptyInAppDto({}); assert.equal(inAppId(id), id); assert.throws(() => inAppId("../other"));
});
test("controller preserves original ClientAuthGuard and same-origin write fence and strict empty DTO", async () => {
  assert.ok(Reflect.getMetadata("__guards__", InAppInboxController).includes(ClientAuthGuard));
  const f = fixture(); await f.provider.deliver(context());
  const c = new InAppInboxController(f.inbox, new ConfigService({ webUrl: "http://127.0.0.1:4775" }));
  const request = { headers: { origin: "http://127.0.0.1:4775" }, client: { id: claims.sub }, clientClaims: claims } as ClientRequest;
  assert.throws(() => c.read(id, {}, {}, { ...request, headers: { origin: "https://evil.test" } } as ClientRequest), /Invalid request origin/);
  assert.throws(() => c.read(id, {}, {}, { ...request, headers: { ...request.headers, "sec-fetch-site": "cross-site" } } as ClientRequest));
  assert.throws(() => c.read(id, {}, { projectId: "project-B" }, request));
  assert.throws(() => c.get(id, { memberId: "other" }, request));
  assert.throws(() => c.list({}, { headers: {} } as ClientRequest), /Invalid client session/);
  assert.equal((await c.read(id, {}, {}, request)).id, id);
});
test("SQL repository binds project/recipient on list/get/read and never interpolates identifiers or body", async () => {
  const calls: { sql: string; values: unknown[] }[] = [];
  let replies: unknown[][] = [];
  const tx = { $queryRaw: async (parts: TemplateStringsArray, ...values: unknown[]) => { calls.push({ sql: parts.join("?"), values }); return replies.shift(); } } as unknown as InAppTransaction;
  const store = new SqlInAppStore(), scope = { projectId: "project-A", recipientId: claims.sub };
  replies = [[{ items: [], total: 0 }], [], [{ readAt: new Date() }]];
  await store.list(tx, scope, { page: 2, pageSize: 20, filter: "unread" });
  await assert.rejects(store.get(tx, scope, id), /Notification not found/);
  await store.markRead(tx, scope, id);
  for (const call of calls) { assert.ok(call.values.includes(scope.projectId)); assert.ok(call.values.includes(scope.recipientId)); assert.match(call.sql, /project_id=\?/); assert.match(call.sql, /recipient_id=\?/); }
  assert.match(calls[2].sql, /FOR UPDATE/); assert.ok(!calls[0].sql.includes(" body"));
});
test("SQL unique conflict verifies input consistency and retries return original UUID", async () => {
  const c = context(); let replies: unknown[][] = [[], [{ id, ...c }]];
  const sql: string[] = [];
  const tx = { $queryRaw: async (parts: TemplateStringsArray) => { sql.push(parts.join("?")); return replies.shift(); } } as unknown as InAppTransaction;
  const store = new SqlInAppStore(); assert.deepEqual(await store.put(tx, c), { id, created: false });
  assert.match(sql[0], /ON CONFLICT \(project_id, idempotency_key\) DO NOTHING/);
  replies = [[], [{ id, ...c, recipientId: "other" }]]; await assert.rejects(store.put(tx, c), /Notification idempotency conflict/);
});
test("SQL unread write scopes original recipient/project, locks first and only sets NULL readAt", async () => {
  const at = new Date(), calls: { sql: string; values: unknown[] }[] = [];
  const replies = [[{ readAt: null }], [{ readAt: at }]];
  const tx = { $queryRaw: async (parts: TemplateStringsArray, ...values: unknown[]) => { calls.push({ sql: parts.join("?"), values }); return replies.shift(); } } as unknown as InAppTransaction;
  const receipt = await new SqlInAppStore().markRead(tx, { projectId: "project-A", recipientId: claims.sub }, id);
  assert.deepEqual(receipt, { id, readAt: at, changed: true }); assert.match(calls[0].sql, /FOR UPDATE/);
  assert.match(calls[1].sql, /read_at IS NULL/); assert.match(calls[1].sql, /clock_timestamp\(\)/);
  assert.deepEqual(calls[1].values, [id, "project-A", claims.sub]);
});
