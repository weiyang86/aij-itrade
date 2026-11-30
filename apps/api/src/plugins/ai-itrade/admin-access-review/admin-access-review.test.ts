import "reflect-metadata";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { ConflictException, ForbiddenException, HttpException, NotFoundException, UnauthorizedException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { AdminRequest } from "../../../auth/auth.types";
import { AdminAccessReviewService } from "./admin-access-review.service";
import { createRequest, decisionRequest, enterpriseQuery, page, pageQuery, scopedPageQuery } from "./dto";
import type { AdminAccessReviewAccessPort, AdminAccessReviewGrantPort, ApplicantReference, ReviewScope } from "./ports";
import { requestItem } from "./projector";
import { ReviewRepository, type DecisionUpdate, type NewRequest, type RequestRecord, type ReviewRepositoryPort } from "./repository";

const applicant = "11111111-1111-4111-8111-111111111111";
const reviewer = "22222222-2222-4222-8222-222222222222";
const target = "33333333-3333-4333-8333-333333333333";
const other = "44444444-4444-4444-8444-444444444444";
const sha = (input: unknown) => createHash("sha256").update(JSON.stringify(input)).digest("hex");
const status = (code: number) => (error: unknown) => error instanceof HttpException && error.getStatus() === code;
const createBody = { enterpriseId: "enterprise-A", targetSysUserId: target, reason: "处理企业只读查询", idempotencyKey: "request-1" };
const decideBody = { expectedRevision: 1, idempotencyKey: "decision-1", decision: "approve", reason: "已独立核对工作需要" };

function harness() {
  const users = new Map([applicant, reviewer, target, other].map(id => [id, { name: id === applicant ? "申请管理员" : id === reviewer ? "复核管理员" : "目标管理员",
    active: true, superAdmin: false, version: 1 }]));
  const sessions = new Map([applicant, reviewer, target, other].map(id => [id, { id: "session-" + id, active: true, tokenVersion: 3, expiresAt: new Date(Date.now() + 900000) }]));
  const authorities = new Map([applicant, reviewer, target, other].map(id => [id, { manage: true, grantManage: true, version: 1 }]));
  type Grant = { id: string; mode: string; status: string; deleted: boolean; version: number };
  let data = { rows: new Map<string, RequestRecord>(), grants: new Map<string, Grant>(), audits: [] as string[] };
  const state = { project: "project-A", namespace: "namespace-A", enterprise: "enterprise-A", workspace: "workspace-A", plugin: true,
    allowed: true, auditFails: false, afterAudit: undefined as (() => void) | undefined, applyCalls: 0, commits: 0, rollbacks: 0,
    sourceAfterApply: undefined as (() => void) | undefined, forceCasConflict: false, failFinalHook: false };
  const request = (actor = applicant): AdminRequest => ({ user: { id: actor, username: "unused", realName: "unused", isSuperAdmin: false },
    adminSession: { sub: actor, sessionId: sessions.get(actor)!.id, tokenVersion: 3, transport: "cookie" }, correlationId: "cid" } as AdminRequest);
  const tx = {} as Prisma.TransactionClient;
  const authority = (id: string) => sha([id, authorities.get(id), users.get(id)?.version]);
  const assertActor = (id: string) => {
    if (!users.get(id)?.active || !sessions.get(id)?.active || sessions.get(id)!.expiresAt.getTime() <= Date.now()) throw new UnauthorizedException();
    if (!authorities.get(id)?.manage || !authorities.get(id)?.grantManage || !state.allowed) throw new ForbiddenException();
    if (!state.plugin) throw new NotFoundException();
  };
  let queue = Promise.resolve();
  const access: AdminAccessReviewAccessPort = {
    async directory(req, operation) {
      const id = req.adminSession!.sub; assertActor(id);
      return operation({ tx, projectId: state.project, namespace: state.namespace, actorSysUserId: id,
        actorSession: req.adminSession!, permissions: ["view", "grant-manage"], correlationId: "cid", workspaceIds: [state.workspace] });
    },
    async run(req, _event, selection, operation) {
      let release!: () => void;
      const previous = queue; queue = new Promise<void>(resolve => { release = resolve; }); await previous;
      const before = structuredClone(data);
      try {
        const actor = req.adminSession!.sub; assertActor(actor);
        if (req.user?.id !== actor || req.adminSession!.tokenVersion !== sessions.get(actor)!.tokenVersion) throw new UnauthorizedException();
        if (selection.enterpriseId !== state.enterprise) throw new NotFoundException();
        const checks: (() => Promise<void>)[] = [];
        const scope: ReviewScope = { tx, projectId: state.project, namespace: state.namespace, enterpriseId: state.enterprise,
          workspaceId: state.workspace, actorSysUserId: actor, actorSession: req.adminSession!, actorSessionExpiresAt: sessions.get(actor)!.expiresAt,
          permissions: ["view", "request", "review", "grant-manage"], correlationId: "cid", actorAuthorityFingerprint: authority(actor),
          registerFinalCheck: check => checks.push(check) };
        const result = await operation(scope);
        assertActor(actor); for (const check of checks) await check();
        if (state.auditFails) throw new Error("original audit failed");
        data.audits.push("original-success"); state.afterAudit?.();
        for (const check of checks) await check();
        assertActor(actor); if (state.failFinalHook) throw new UnauthorizedException();
        state.commits++; return result;
      } catch (error) {
        data = before; state.rollbacks++; throw error;
      } finally { release(); }
    }
  };
  const grants: AdminAccessReviewGrantPort = {
    async targets(_scope, query) { return page([{ sysUserId: target, displayName: users.get(target)!.name }], 1, query, row => row); },
    async snapshot(scope, id) {
      assert.equal(scope.tx, tx);
      const user = users.get(id); if (!user?.active || user.superAdmin || id === scope.actorSysUserId) throw new NotFoundException();
      const g = data.grants.get(id);
      return { target: { sysUserId: id, displayName: user.name }, targetFingerprint: sha([id, user]),
        grantFingerprint: g ? sha(g) : null, grant: g ? { kind: "existing", ...g } : { kind: "never-granted" } };
    },
    async assertApplicantCurrent(scope, a: ApplicantReference) {
      assert.equal(scope.tx, tx); assertActor(a.sysUserId);
      const s = sessions.get(a.sysUserId)!;
      if (s.id !== a.sessionId || s.tokenVersion !== a.tokenVersion || a.transport !== "cookie") throw new UnauthorizedException();
      if (a.authorityFingerprint !== authority(a.sysUserId)) throw new ConflictException();
    },
    async applyRead(scope, id, expected) {
      state.applyCalls++; const current = await grants.snapshot(scope, id);
      if (current.grant.kind !== "never-granted" || current.grantFingerprint !== expected.grantFingerprint
        || current.targetFingerprint !== expected.targetFingerprint) throw new ConflictException();
      const g = { id: "original-grant-1", mode: "read", status: "active", deleted: false, version: 1 };
      data.grants.set(id, g); state.sourceAfterApply?.(); return { grantId: g.id, fingerprint: sha(g) };
    }
  };
  const scopeMatches = (scope: ReviewScope, row: RequestRecord) => row.projectId === scope.projectId && row.namespace === scope.namespace
    && row.enterpriseId === scope.enterpriseId && row.workspaceId === scope.workspaceId;
  const repository: ReviewRepositoryPort = {
    async directory(_scope, query) { return page([{ enterpriseId: state.enterprise, workspaceId: state.workspace, name: "企业 A", synthetic: true }], 1, query, row => row); },
    async lockCreateKey() {},
    async findByCreateKey(scope, key) { return [...data.rows.values()].find(r => r.projectId === scope.projectId && r.namespace === scope.namespace
      && r.applicantSysUserId === scope.actorSysUserId && r.requestKey === key) ?? null; },
    async create(_scope, row) { data.rows.set(row.id, { ...row, applicantName: users.get(row.applicantSysUserId)!.name,
      targetName: users.get(row.targetSysUserId)!.name, reviewerName: null }); },
    async find(scope, id) { const r = data.rows.get(id); return r && scopeMatches(scope, r) ? r : null; },
    async list(scope, query) { const all = [...data.rows.values()].filter(r => scopeMatches(scope, r));
      return { items: all.slice((query.page - 1) * 20, query.page * 20), total: all.length }; },
    async assertDecisionKeyAvailable(scope, key, id) {
      if ([...data.rows.values()].some(r => r.id !== id && r.reviewerSysUserId === scope.actorSysUserId && r.decisionKey === key)) throw new ConflictException();
    },
    async decide(scope, id, revision, update) {
      const r = data.rows.get(id)!;
      if (state.forceCasConflict || r.revision !== revision || r.state !== "pending") throw new ConflictException();
      data.rows.set(id, { ...r, ...update, revision: revision + 1, reviewerName: users.get(scope.actorSysUserId)!.name });
    }
  };
  const service = new AdminAccessReviewService(access, grants, repository);
  const create = (body = createBody, actor = applicant) => service.create(request(actor), body);
  const decide = (id: string, body = decideBody, actor = reviewer) => service.decide(request(actor), id, { enterpriseId: state.enterprise }, body);
  return { service, request, create, decide, users, sessions, authorities, state, grants, repository, access, authority, tx,
    data: () => data, row: (id: string) => data.rows.get(id)! };
}

test("original project:environment namespace survives the real port boundary", async () => {
  const h = harness(); h.state.namespace = "ai-itrade:test";
  const r = await h.create();
  assert.equal(r.state, "pending");
  assert.equal(h.row(r.id).namespace, "ai-itrade:test");
  assert.equal((await h.decide(r.id)).state, "approved");
});

test("strict DTO rejects all authority/mode/identity injection and noncanonical inputs", () => {
  assert.deepEqual(createRequest(createBody), createBody);
  for (const key of ["projectId", "namespace", "workspaceId", "actorSysUserId", "applicantSysUserId", "mode", "requestedMode", "sessionId", "targetSnapshot", "grant"]) {
    assert.throws(() => createRequest({ ...createBody, [key]: "forged" }), status(400));
  }
  for (const reason of ["", " ", " trimmed", "trimmed ", "x".repeat(1001), "bad\u0000value"]) assert.throws(() => createRequest({ ...createBody, reason }), status(400));
  for (const id of [null, "", 123, "bad id", "../other", "id?x", "A".repeat(129)]) assert.throws(() => createRequest({ ...createBody, targetSysUserId: id }), status(400));
  for (const revision of ["1", 0, -1, 1.5, Infinity, 2147483647]) assert.throws(() => decisionRequest({ ...decideBody, expectedRevision: revision }), status(400));
  for (const decision of ["grant", "manage", "reject", "APPROVE", null]) assert.throws(() => decisionRequest({ ...decideBody, decision }), status(400));
  assert.throws(() => decisionRequest({ ...decideBody, actor: reviewer }), status(400));
  assert.throws(() => createRequest(Object.assign(Object.create({ mode: "manage" }), createBody)), status(400));
  assert.throws(() => pageQuery({ page: "01" }), status(400)); assert.throws(() => pageQuery({ pageSize: 200 }), status(400));
  assert.throws(() => scopedPageQuery({ enterpriseId: "A", projectId: "foreign" }), status(400));
  assert.throws(() => enterpriseQuery({ enterpriseId: "A", page: 1 }), status(400));
  assert.deepEqual(pageQuery({}), { page: 1, pageSize: 20 });
});

test("missing production owners fail closed and never use a mock fallback", async () => {
  const service = new AdminAccessReviewService();
  await assert.rejects(async () => service.create({} as AdminRequest, createBody), status(503));
  await assert.rejects(async () => service.directory({} as AdminRequest, {}), status(503));
  const h = harness(); const noGrant = new AdminAccessReviewService(h.access, undefined, h.repository);
  await assert.rejects(async () => noGrant.create(h.request(), createBody), status(503));
  assert.equal(h.data().rows.size, 0);
});

test("create/approve and exact repeated create/decision serialize safe DTO and apply only once", async () => {
  const h = harness(); const r = await h.create();
  assert.equal(r.state, "pending"); assert.equal(r.requestedMode, "read"); assert.equal(r.revision, 1);
  assert.equal(r.expiresAt, h.sessions.get(applicant)!.expiresAt.toISOString());
  assert.equal((await h.create()).id, r.id); assert.equal(h.data().rows.size, 1);
  const approved = await h.decide(r.id); assert.equal(approved.state, "approved"); assert.equal(approved.revision, 2);
  assert.equal(approved.decision!.reviewer.sysUserId, reviewer); assert.equal(h.state.applyCalls, 1);
  assert.deepEqual(await h.decide(r.id), approved); assert.deepEqual(await h.create(), approved); assert.equal(h.state.applyCalls, 1);
  assert.deepEqual(await h.service.list(h.request(), { enterpriseId: "enterprise-A" }), { items: [approved], total: 1, page: 1, pageSize: 20 });
  assert.deepEqual(await h.service.detail(h.request(), r.id, { enterpriseId: "enterprise-A" }), approved);
  const wire = JSON.stringify(approved);
  for (const secret of ["session-", "tokenVersion", "authorityFingerprint", "targetFingerprint", "grantFingerprint", "requestKey", "decisionKey", "password", "email", "username", "grantId"]) assert.equal(wire.includes(secret), false);
  assert.deepEqual(Object.keys(approved), ["id", "enterpriseId", "workspaceId", "applicant", "target", "requestedMode", "reason", "state", "revision", "createdAt", "expiresAt", "decision"]);
});

test("return persists independent reason and never mutates a grant, including exact replay", async () => {
  const h = harness(), r = await h.create(); const body = { ...decideBody, decision: "return", reason: "请补充工作需要" };
  const returned = await h.decide(r.id, body); assert.equal(returned.state, "returned");
  assert.deepEqual(await h.decide(r.id, body), returned); assert.equal(h.state.applyCalls, 0); assert.equal(h.data().grants.size, 0);
  await assert.rejects(h.decide(r.id), status(409));
});

test("requester/target cannot review and requester cannot request own grant", async () => {
  const h = harness(), r = await h.create();
  await assert.rejects(h.decide(r.id, decideBody, applicant), status(403));
  await assert.rejects(h.decide(r.id, decideBody, target), status(403));
  await assert.rejects(h.create({ ...createBody, targetSysUserId: applicant }), status(403));
  assert.equal(h.state.applyCalls, 0); assert.equal(h.row(r.id).state, "pending");
});

test("exact request key is scoped to applicant and rejects altered body, decision key cannot cross requests", async () => {
  const h = harness(), r = await h.create();
  await assert.rejects(h.create({ ...createBody, reason: "changed" }), status(409));
  const second = await h.create({ ...createBody, targetSysUserId: other, idempotencyKey: "request-2" });
  await h.decide(r.id);
  await assert.rejects(h.decide(second.id), status(409));
  assert.equal(h.data().grants.has(other), false); assert.equal(h.state.applyCalls, 1);
  for (const body of [{ ...decideBody, reason: "altered" }, { ...decideBody, expectedRevision: 2 }, { ...decideBody, idempotencyKey: "another-key" }]) {
    await assert.rejects(h.decide(r.id, body), status(409));
  }
  await assert.rejects(h.decide(r.id, decideBody, other), status(409));
});

test("CAS and serialized approve/return race yields exactly one decision", async () => {
  const h = harness(), r = await h.create();
  const results = await Promise.allSettled([h.decide(r.id), h.decide(r.id, { ...decideBody, decision: "return", idempotencyKey: "return-key" })]);
  assert.equal(results.filter(r => r.status === "fulfilled").length, 1);
  const failed = results.find(r => r.status === "rejected") as PromiseRejectedResult; assert.ok(status(409)(failed.reason));
  assert.equal(h.state.applyCalls, 1); assert.equal(h.data().grants.size, 1); assert.equal(h.row(r.id).revision, 2);
});

test("two concurrent exact requests return the same immutable request", async () => {
  const h = harness(); const [a, b] = await Promise.all([h.create(), h.create()]);
  assert.equal(a.id, b.id); assert.equal(h.data().rows.size, 1);
});

test("two pending requests for one target cannot both approve or overwrite the original grant", async () => {
  const h = harness(), first = await h.create(), second = await h.create({ ...createBody, idempotencyKey: "request-2" });
  await h.decide(first.id);
  await assert.rejects(h.decide(second.id, { ...decideBody, idempotencyKey: "decision-2" }), status(409));
  assert.equal(h.row(second.id).state, "pending"); assert.equal(h.state.applyCalls, 1);
});

test("source grant versions are opaque: persist and compare exact original owner fingerprints", async () => {
  const h = harness(), snapshot = h.grants.snapshot.bind(h.grants), apply = h.grants.applyRead.bind(h.grants);
  const targetFingerprint = "a".repeat(64), originalGrantVersion = "f".repeat(64);
  h.grants.snapshot = async (scope, id) => {
    const s = await snapshot(scope, id);
    return { ...s, targetFingerprint, grantFingerprint: s.grant.kind === "existing" ? originalGrantVersion : null };
  };
  h.grants.applyRead = async (scope, id, expected) => {
    assert.deepEqual(expected, { targetFingerprint, grantFingerprint: null });
    const value = await apply(scope, id, expected); return { ...value, fingerprint: originalGrantVersion };
  };
  const r = await h.create(); await h.decide(r.id);
  assert.equal(h.row(r.id).targetFingerprint, targetFingerprint); assert.equal(h.row(r.id).grantFingerprint, originalGrantVersion);
  await h.decide(r.id); assert.equal(h.state.applyCalls, 1);
});

test("a failed create audit rolls back the request and permits a later exact retry", async () => {
  const h = harness(); h.state.auditFails = true;
  await assert.rejects(h.create()); assert.equal(h.data().rows.size, 0); assert.equal(h.data().audits.length, 0);
  h.state.auditFails = false; const r = await h.create(); assert.equal(r.state, "pending"); assert.equal(h.data().rows.size, 1);
});

test("a source returning an invalid applied grant reference cannot commit a decision", async () => {
  const h = harness(), r = await h.create(), apply = h.grants.applyRead.bind(h.grants);
  h.grants.applyRead = async (...args) => { await apply(...args); return { grantId: "invalid grant", fingerprint: "wrong" }; };
  await assert.rejects(h.decide(r.id), status(503)); assert.equal(h.row(r.id).state, "pending"); assert.equal(h.data().grants.size, 0);
});

test("malformed adapter scope cannot substitute another identity or omit final source checks", async () => {
  for (const mutate of [
    (s: ReviewScope) => ({ ...s, actorSysUserId: other }),
    (s: ReviewScope) => ({ ...s, workspaceId: "bad id" }),
    (s: ReviewScope) => ({ ...s, actorAuthorityFingerprint: "unversioned" }),
    (s: ReviewScope) => ({ ...s, registerFinalCheck: undefined } as unknown as ReviewScope),
  ]) {
    const h = harness(), run = h.access.run.bind(h.access);
    h.access.run = (req, event, selection, operation) => run(req, event, selection, scope => operation(mutate(scope)));
    await assert.rejects(h.create(), status(503)); assert.equal(h.data().rows.size, 0);
  }
});

for (const state of ["suspended", "disabled", "active", "deleted"]) test("no historical/current grant restoration: " + state, async () => {
  const h = harness(); h.data().grants.set(target, { id: "original-existing", mode: "read", status: state, deleted: state === "deleted", version: 1 });
  await assert.rejects(h.create(), status(409)); assert.equal(h.data().rows.size, 0); assert.equal(h.state.applyCalls, 0);
});

for (const [name, change, code] of [
  ["applicant disabled", (h: ReturnType<typeof harness>) => { h.users.get(applicant)!.active = false; }, 401],
  ["applicant revoked session", (h: ReturnType<typeof harness>) => { h.sessions.get(applicant)!.active = false; }, 401],
  ["applicant expired session", (h: ReturnType<typeof harness>) => { h.sessions.get(applicant)!.expiresAt = new Date(0); }, 401],
  ["applicant token version", (h: ReturnType<typeof harness>) => { h.sessions.get(applicant)!.tokenVersion++; }, 401],
  ["applicant explicit manage removed", (h: ReturnType<typeof harness>) => { h.authorities.get(applicant)!.manage = false; }, 403],
  ["applicant grant-manage removed", (h: ReturnType<typeof harness>) => { h.authorities.get(applicant)!.grantManage = false; }, 403],
  ["applicant authority changed", (h: ReturnType<typeof harness>) => { h.authorities.get(applicant)!.version++; }, 409],
  ["target disabled", (h: ReturnType<typeof harness>) => { h.users.get(target)!.active = false; }, 404],
  ["target now superadmin", (h: ReturnType<typeof harness>) => { h.users.get(target)!.superAdmin = true; }, 404],
  ["target source changed", (h: ReturnType<typeof harness>) => { h.users.get(target)!.version++; }, 409],
  ["target grant changed", (h: ReturnType<typeof harness>) => { h.data().grants.set(target, { id: "new", mode: "read", status: "active", deleted: false, version: 1 }); }, 409],
] as const) test(name + " refuses approval and return without grant writes", async () => {
  for (const decision of ["approve", "return"]) {
    const h = harness(), r = await h.create(); change(h);
    await assert.rejects(h.decide(r.id, { ...decideBody, decision }), status(code));
    assert.equal(h.row(r.id).state, "pending"); assert.equal(h.state.applyCalls, 0);
  }
});

test("expired request and stale revisions reject before mutation", async () => {
  const h = harness(), r = await h.create();
  await assert.rejects(h.decide(r.id, { ...decideBody, expectedRevision: 2 }), status(409));
  h.row(r.id).expiresAt = new Date(0);
  await assert.rejects(h.decide(r.id), status(409)); assert.equal(h.state.applyCalls, 0);
});

for (const [name, change] of [
  ["revoked", (g: { status: string }) => { g.status = "suspended"; }],
  ["deleted", (g: { deleted: boolean }) => { g.deleted = true; }],
  ["different mode", (g: { mode: string }) => { g.mode = "manage"; }],
  ["same rights different version", (g: { version: number }) => { g.version++; }],
] as const) test("approved replay never recreates a " + name + " original grant", async () => {
  const h = harness(), r = await h.create(); await h.decide(r.id); change(h.data().grants.get(target)!);
  await assert.rejects(h.decide(r.id), status(409)); await assert.rejects(h.create(), status(409)); assert.equal(h.state.applyCalls, 1);
});

test("hard-deleted approved grant cannot be recreated by a decision retry", async () => {
  const h = harness(), r = await h.create(); await h.decide(r.id); h.data().grants.delete(target);
  await assert.rejects(h.decide(r.id), status(409)); assert.equal(h.state.applyCalls, 1);
});

for (const mode of ["audit", "CAS", "last actor clock", "post-audit applicant clock", "post-audit target", "post-apply target"]) {
  test(mode + " failure rolls metadata and original grant back together (simulated original tx)", async () => {
    const h = harness(), r = await h.create(); const audits = h.data().audits.length;
    if (mode === "audit") h.state.auditFails = true;
    if (mode === "CAS") h.state.forceCasConflict = true;
    if (mode === "last actor clock") h.state.failFinalHook = true;
    if (mode === "post-audit applicant clock") h.state.afterAudit = () => { h.sessions.get(applicant)!.expiresAt = new Date(0); };
    if (mode === "post-audit target") h.state.afterAudit = () => { h.users.get(target)!.version++; };
    if (mode === "post-apply target") h.state.sourceAfterApply = () => { h.users.get(target)!.version++; };
    await assert.rejects(h.decide(r.id)); assert.equal(h.row(r.id).state, "pending");
    assert.equal(h.data().grants.size, 0); assert.equal(h.data().audits.length, audits); assert.ok(h.state.rollbacks > 0);
  });
}

test("project/namespace/enterprise/workspace scope changes cannot retrieve old metadata", async () => {
  for (const key of ["project", "namespace", "enterprise", "workspace"] as const) {
    const h = harness(), r = await h.create(); h.state[key] = "foreign";
    await assert.rejects(h.service.detail(h.request(), r.id, { enterpriseId: h.state.enterprise }), status(404));
    await assert.rejects(h.decide(r.id), status(404));
    assert.deepEqual(await h.service.list(h.request(), { enterpriseId: h.state.enterprise }), { items: [], total: 0, page: 1, pageSize: 20 });
    assert.equal(h.state.applyCalls, 0);
  }
});

test("view/target routes use explicit owner even for empty pages", async () => {
  const h = harness(); assert.equal((await h.service.directory(h.request(), {})).items.length, 1);
  assert.deepEqual(await h.service.targets(h.request(), { enterpriseId: "enterprise-A" }), { items: [{ sysUserId: target, displayName: "目标管理员" }], total: 1, page: 1, pageSize: 20 });
  h.state.allowed = false;
  await assert.rejects(h.service.targets(h.request(), { enterpriseId: "enterprise-A" }), status(403));
  await assert.rejects(h.service.list(h.request(), { enterpriseId: "enterprise-A", page: 2 }), status(403));
  h.state.allowed = true; h.authorities.get(applicant)!.manage = false; h.users.get(applicant)!.superAdmin = true;
  await assert.rejects(h.create(), status(403));
});

test("real SQL repository uses parameterized metadata-only source and scoped CAS", async () => {
  const h = harness(), r = await h.create(); const row = h.row(r.id); const queries: { text: string; values: unknown[] }[] = [];
  const raw = (strings: unknown, values: unknown[]) => {
    if (Array.isArray(strings)) return { text: strings.join("?"), values };
    const sql = strings as { sql: string; values: unknown[] }; return { text: sql.sql, values: sql.values };
  };
  let affected = 1;
  const tx = { $queryRaw: async (strings: unknown, ...values: unknown[]) => {
    const q = raw(strings, values); queries.push(q);
    if (q.text.includes("WITH scoped")) return [{ items: [row], total: 1 }];
    if (q.text.includes("SELECT id FROM")) return [];
    return [row];
  }, $executeRaw: async (strings: unknown, ...values: unknown[]) => { queries.push(raw(strings, values)); return affected; } } as unknown as Prisma.TransactionClient;
  const scope: ReviewScope = { tx, projectId: row.projectId, namespace: row.namespace, enterpriseId: row.enterpriseId, workspaceId: row.workspaceId,
    actorSysUserId: applicant, actorSession: h.request().adminSession!, actorSessionExpiresAt: h.sessions.get(applicant)!.expiresAt,
    actorAuthorityFingerprint: h.authority(applicant), permissions: [], correlationId: "cid", registerFinalCheck() {} };
  const repository = new ReviewRepository();
  await repository.lockCreateKey(scope, "key"); await repository.findByCreateKey(scope, "key"); await repository.find(scope, row.id, true);
  await repository.list(scope, { page: 1, pageSize: 20 });
  const maliciousReason = "reason'); DROP TABLE sys_user;--";
  await repository.create(scope, { ...row, reason: maliciousReason } as NewRequest);
  await repository.assertDecisionKeyAvailable(scope, "decision", row.id);
  const update: DecisionUpdate = { state: "returned", reviewerSysUserId: reviewer, decision: "return", decisionReason: "reason",
    decisionKey: "key", decisionHash: sha("decision"), decidedAt: new Date(), grantId: null, grantFingerprint: null };
  await repository.decide(scope, row.id, 1, update); affected = 0;
  await assert.rejects(repository.decide(scope, row.id, 1, update), status(409));
  const sql = queries.map(q => q.text).join("\n");
  assert.match(sql, /FOR UPDATE OF r/); assert.match(sql, /state='pending' AND revision=/);
  assert.equal(sql.includes(maliciousReason), false); assert.ok(queries.some(q => q.values.includes(maliciousReason)));
  assert.equal(/(?:INSERT INTO|UPDATE|DELETE FROM) public\.admin_workspace_grant/.test(sql), false);
  assert.equal(/password_hash|email|username|token_value|csrf|authorization/i.test(sql), false);
  const cas = queries.at(-1)!;
  for (const field of ["namespace", "project_id", "enterprise_id", "workspace_id", "id", "revision"]) assert.ok(cas.text.includes(field));
  for (const value of [row.namespace, row.projectId, row.enterpriseId, row.workspaceId, row.id, 1]) assert.ok(cas.values.includes(value));
});

test("real projector emits ISO dates and safe nonempty/empty/detail serialization", () => {
  const r = sampleRecord(); const detail = requestItem(r);
  assert.deepEqual(page([r], 1, { page: 1, pageSize: 20 }, requestItem), { items: [detail], total: 1, page: 1, pageSize: 20 });
  assert.deepEqual(page([], 0, { page: 1, pageSize: 20 }, requestItem), { items: [], total: 0, page: 1, pageSize: 20 });
  assert.equal(detail.createdAt, "2026-11-30T15:45:00.000Z"); assert.equal(detail.expiresAt, "2026-11-30T16:00:00.000Z");
  assert.equal(detail.decision!.decidedAt, "2026-11-30T15:46:00.000Z");
  assert.throws(() => requestItem({ ...r, revision: 9 }), status(503));
  if (process.env.ITRADE_WRITE_SAMPLES === "1") {
    const directory = join(__dirname, ".artifacts"); mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, "wire-samples.json"), JSON.stringify({ createBody: createRequest(createBody), decisionBody: decisionRequest(decideBody),
      nonemptyPage: page([r], 1, { page: 1, pageSize: 20 }, requestItem), emptyPage: page([], 0, { page: 1, pageSize: 20 }, requestItem), detail }, null, 2) + "\n");
  }
});

export function sampleRecord(): RequestRecord {
  return { id: "55555555-5555-4555-8555-555555555555", namespace: "aij-itrade", projectId: "project-A", enterpriseId: "enterprise-A", workspaceId: "workspace-A",
    applicantSysUserId: applicant, applicantName: "申请管理员", targetSysUserId: target, targetName: "目标管理员",
    applicantSessionId: "INTERNAL_SESSION_REFERENCE", applicantTokenVersion: 3, applicantTransport: "cookie", applicantAuthorityFingerprint: sha("authority"),
    targetFingerprint: sha("target"), beforeGrantFingerprint: null, requestKey: "INTERNAL_KEY", requestHash: sha("request"), schemaVersion: 1,
    reason: "处理企业只读查询", state: "approved", revision: 2, createdAt: new Date("2026-11-30T15:45:00Z"), expiresAt: "2026-12-01T00:00:00+08:00",
    reviewerSysUserId: reviewer, reviewerName: "复核管理员", decision: "approve", decisionReason: "已独立核对工作需要", decisionKey: "INTERNAL_DECISION_KEY",
    decisionHash: sha("decision"), decidedAt: "2026-11-30T15:46:00.000Z", grantId: "INTERNAL_ORIGINAL_GRANT_REFERENCE", grantFingerprint: sha("original-grant") };
}
