import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { ConflictException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { GUARDS_METADATA, PATH_METADATA } from "@nestjs/common/constants";
import type { Prisma } from "@prisma/client";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { personalPreferencesInput, serializePersonalPreferences } from "./personal-preferences.dto";
import { PersonalPreferencesRepository } from "./personal-preferences.repository";
import { personalPreferencesFixture } from "./test-fixture";
import { PersonalPreferencesController } from "./personal-preferences.controller";

const input = { expectedRevision: 0, uiLocale: "th", defaultBusinessLanguage: "vi" };
const status = (code: number) => (e: unknown) => !!e && typeof e === "object" && "getStatus" in e && (e as { getStatus(): number }).getStatus() === code;

test("default without a row is project-scoped, UI zh, revision0; GET has no side effects", async () => {
  const f = personalPreferencesFixture(), data = await f.service.read(f.request);
  assert.deepEqual(data, { projectId: "project-A", memberId: "member-A", revision: 0, uiLocale: "zh",
    defaultBusinessLanguage: "id", source: "project-default", updatedAt: null });
  assert.deepEqual(f.actions, ["read"]); assert.equal(f.audits.length, 0); assert.equal(f.rows.length, 0);
});

test("save, explicit ISO serializer, re-read and next revision share the existing tx audit owner", async () => {
  const f = personalPreferencesFixture(), first = await f.service.save(f.request, input);
  assert.equal(first.revision, 1); assert.equal(first.source, "personal"); assert.equal(typeof first.updatedAt, "string");
  assert.deepEqual(await f.service.read(f.request), first);
  const second = await f.service.save(f.request, { ...input, expectedRevision: 1, uiLocale: "en" });
  assert.equal(second.revision, 2); assert.equal(second.uiLocale, "en"); assert.equal(f.rows.length, 1);
  assert.equal(f.audits.length, 2);
  const audit = f.audits[1] as { data: { beforeData: { revision: number }; afterData: { revision: number }; userId: string; requestSummary: unknown } };
  assert.equal(audit.data.beforeData.revision, 1); assert.equal(audit.data.afterData.revision, 2); assert.equal(audit.data.userId, "member-A");
  assert.deepEqual(audit.data.requestSummary, { correlationId: "cid-synthetic", projectId: "project-A", memberId: "member-A" });
  assert.ok(f.queries.every(query => !query.sql.includes("member-A") && !query.sql.includes("project-A")));
});

test("CAS0 and stale revisions fail 409, preserving persisted row and audit count", async () => {
  const f = personalPreferencesFixture(); await f.service.save(f.request, input);
  await assert.rejects(f.service.save(f.request, { ...input, uiLocale: "en" }), status(409));
  await assert.rejects(f.service.save(f.request, { ...input, expectedRevision: 9 }), status(409));
  assert.equal(f.rows[0].uiLocale, "th"); assert.equal(f.audits.length, 1);
});

test("repository catches concurrent CAS misses including INSERT ON CONFLICT, with no overwrite fallback", async () => {
  const sql: string[] = [];
  const scope = { tx: { async $queryRaw(strings: TemplateStringsArray) { sql.push(strings.join("?")); return []; } } as unknown as Prisma.TransactionClient,
    projectId: "project-A", memberId: "member-A", correlationId: null, defaultBusinessLanguage: "zh" as const };
  const repository = new PersonalPreferencesRepository();
  await assert.rejects(repository.save(scope, personalPreferencesInput(input)), ConflictException);
  await assert.rejects(repository.save(scope, personalPreferencesInput({ ...input, expectedRevision: 1 })), ConflictException);
  assert.match(sql[0], /ON CONFLICT \(project_id, member_id\) DO NOTHING/);
  assert.match(sql[1], /WHERE project_id = \? AND member_id = \? AND revision = \?/);
});

test("unknown authority, aliases, missing/invalid languages and noninteger CAS are rejected before persistence", () => {
  for (const bad of [null, [], "zh", {}, { ...input, memberId: "member-B" }, { ...input, enterpriseId: "enterprise-A" },
    { ...input, projectId: "project-B" }, { ...input, workspaceId: "workspace-A" }, { ...input, uiLocale: "zh-CN" },
    { ...input, uiLocale: "EN" }, { ...input, defaultBusinessLanguage: "fr" }, { ...input, defaultBusinessLanguage: null },
    { ...input, expectedRevision: "0" }, { ...input, expectedRevision: -1 }, { ...input, expectedRevision: true },
    { ...input, expectedRevision: 1.1 }, { ...input, expectedRevision: 2147483647 }]) {
    assert.throws(() => personalPreferencesInput(bad), status(400));
  }
  for (const key of ["constructor", "__proto__", "prototype"]) {
    assert.throws(() => personalPreferencesInput(JSON.parse(JSON.stringify(input).slice(0, -1) + `,"${key}":"bad"}`)), status(400));
  }
});

test("GET query/body selectors cannot delegate across users; anonymous access is delegated to the sole gate", async () => {
  const f = personalPreferencesFixture();
  assert.throws(() => f.service.read(f.request, { memberId: "member-B" }), status(400));
  assert.throws(() => f.service.read(f.request, { enterpriseId: "A" }), status(400));
  await assert.rejects(f.service.read({} as ClientRequest), status(401));
  await assert.rejects(f.service.save({} as ClientRequest, input), status(401));
  assert.equal(f.rows.length, 0);
  const other = { ...f.request, client: { id: "member-B", email: null, nickname: "Other" }, clientClaims: { sub: "member-B", sessionId: "session-B", tokenVersion: 0 } } as ClientRequest;
  await f.service.save(f.request, input);
  assert.equal((await f.service.read(other)).revision, 0);
  await f.service.save(other, { ...input, uiLocale: "en" });
  assert.equal((await f.service.read(f.request)).uiLocale, "th"); assert.equal((await f.service.read(other)).uiLocale, "en");
});

test("audit/storage/pre-return rejection rolls back the candidate transaction; errors expose no internals", async () => {
  const f = personalPreferencesFixture();
  f.failAudit(); await assert.rejects(f.service.save(f.request, input), status(503));
  assert.equal(f.rows.length, 0); assert.equal(f.audits.length, 0);
  f.failAudit(false); await f.service.save(f.request, input);
  f.failStorage(); await assert.rejects(f.service.read(f.request), status(503)); f.failStorage(false);
  f.beforeReturn(() => { throw new UnauthorizedException(); });
  await assert.rejects(f.service.save(f.request, { ...input, expectedRevision: 1, uiLocale: "en" }), status(401));
  assert.equal(f.rows[0].uiLocale, "th"); assert.equal(f.rows[0].revision, 1); assert.equal(f.audits.length, 1);
});

test("serializer refuses wrong owner, invalid language/revision/date and does not invent corrupt preferences", async () => {
  const f = personalPreferencesFixture(); await f.service.save(f.request, input);
  await f.access.run(f.request, "read", async scope => {
    for (const patch of [{ memberId: "member-B" }, { projectId: "project-B" }, { uiLocale: "fr" }, { revision: 0 }, { updatedAt: "bad" }]) {
      assert.throws(() => serializePersonalPreferences(scope, { ...f.rows[0], ...patch } as typeof f.rows[number]), status(503));
    }
  });
});

test("controller reuses original client/plugin guards and browser Origin, with client Cookie-compatible path", async () => {
  const f = personalPreferencesFixture(), controller = new PersonalPreferencesController(f.service, new ConfigService({ webUrl: "http://127.0.0.1:3655" }));
  assert.equal(Reflect.getMetadata(PATH_METADATA, PersonalPreferencesController), "client/plugins/ai-itrade/personal-preferences");
  const guards = Reflect.getMetadata(GUARDS_METADATA, PersonalPreferencesController) as { name: string }[];
  assert.deepEqual(guards.map(guard => guard.name), ["ITradePrivateGuard", "ITradeEnterpriseClientGuard", "PluginEnabledGuard"]);
  const request = { ...f.request, headers: { origin: "http://127.0.0.1:3655", "sec-fetch-site": "same-origin" } } as ClientRequest;
  assert.equal((await controller.save(request, input, {})).revision, 1);
  assert.throws(() => controller.save({ ...request, headers: { origin: "https://other.example" } } as ClientRequest, input, {}), status(403));
  assert.throws(() => controller.save(request, input, { memberId: "member-B" }), status(400));
  assert.equal(f.audits.length, 1);
});
