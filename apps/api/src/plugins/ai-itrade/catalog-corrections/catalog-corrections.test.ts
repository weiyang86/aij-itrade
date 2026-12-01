import assert from "node:assert/strict";
import test from "node:test";
import { BadRequestException } from "@nestjs/common";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { catalogDigest } from "../industry-catalog/industry-catalog.service";
import { importInput } from "../industry-catalog/test-fixture";
import { correctionDto } from "./catalog-corrections.dto";
import { correctionFixture, correctionInput, correctionProducerSample } from "./test-fixture";

const status = (code: number) => (e: unknown) => !!e && typeof e === "object" && "getStatus" in e && typeof e.getStatus === "function" && e.getStatus() === code;
test("transport uses original catalog UTF8/aggregate byte/key rules and rejects extra fields/CAS coercion", () => {
  for (const patch of [{ memberId: "forged" }, { workspaceId: "forged" }, { documentId: "forged" }, { expectedAttempt: "0" }, { expectedAttempt: -1 },
    { expectedAttempt: 4 }, { expectedAttempt: 0.1 }, { title: null }, { content: "\ud800" }, { idempotencyKey: "key\n" }, { content: "中".repeat(18000) }]) {
    assert.throws(() => correctionDto({ ...correctionInput(), ...patch }), BadRequestException);
  }
  assert.equal(correctionDto({ ...correctionInput(), expectedAttempt: 3 }).expectedAttempt, 3);
});
test("new attempt keeps original row/batch immutable and exposes metadata without keys, scope or body", async () => {
  const f = await correctionFixture(), old = structuredClone(f.batch), result = await f.service.correct(f.request, f.rowId, correctionInput());
  assert.equal(result.attempts[0].status, "imported"); assert.equal(result.resolved, true); assert.equal(result.originalInputAvailable, false);
  assert.deepEqual([...f.original.batches().values()][0].rows, old.rows); assert.equal([...f.original.batches().values()][0].invalidRows, 1);
  assert.deepEqual(f.order, ["lock", "row", "attempts"]);
  assert.deepEqual(f.events[0], { action: "operate", event: "enterprise-knowledge.import" });
  for (const key of ["idempotencyKey", "memberId", "workspaceId", "title", "content", "documentCode"]) assert.ok(!JSON.stringify(result).includes(`"${key}"`));
});
test("same-key replays before resolved/CAS/max checks, changed bytes and successful new keys conflict", async () => {
  const f = await correctionFixture(), a = await f.service.correct(f.request, f.rowId, correctionInput());
  const replay = await f.service.correct(f.request, f.rowId, correctionInput());
  assert.equal(replay.idempotentReplay, true); assert.deepEqual(replay.attempts, a.attempts); assert.equal(f.original.creates(), 1);
  await assert.rejects(f.service.correct(f.request, f.rowId, { ...correctionInput(), title: "changed" }), status(409));
  await assert.rejects(f.service.correct(f.request, f.rowId, { ...correctionInput(), idempotencyKey: "new", expectedAttempt: 1 }), status(409));
  assert.equal(f.attempts().length, 1);
});
test("invalid business input records immutable failed attempts; stale expectedAttempt and fourth attempt are rejected", async () => {
  const f = await correctionFixture();
  const failed = { ...correctionInput(), documentCode: "INVALID CODE" };
  await f.service.correct(f.request, f.rowId, failed);
  await assert.rejects(f.service.correct(f.request, f.rowId, { ...failed, idempotencyKey: "stale" }), status(409));
  for (let i = 1; i < 3; i++) await f.service.correct(f.request, f.rowId, { ...failed, idempotencyKey: `failed-${i}`, expectedAttempt: i });
  assert.equal(f.attempts().length, 3); assert.equal(f.original.documents().size, 0); assert.ok(f.attempts().every(a => a.status === "failed"));
  assert.equal((await f.service.correct(f.request, f.rowId, failed)).idempotentReplay, true);
  await assert.rejects(f.service.correct(f.request, f.rowId, { ...correctionInput(), idempotencyKey: "fourth", expectedAttempt: 3 }), status(409));
});
test("raw fingerprint distinguishes normalization bytes and original owner deduplicates normalized content", async () => {
  const f = await correctionFixture();
  const original = await f.original.service.import(f.request, importInput());
  const input = { ...correctionInput(), content: `  ${importInput().content}\r\n  ` };
  const a = await f.service.correct(f.request, f.rowId, input);
  assert.equal(a.attempts[0].status, "duplicate"); assert.equal(a.attempts[0].documentId, original.rows[0].documentId); assert.equal(f.original.creates(), 1);
  assert.equal(a.attempts[0].checksum, catalogDigest(importInput().content));
  await assert.rejects(f.service.correct(f.request, f.rowId, { ...input, content: importInput().content }), status(409));
});
test("current inactive/deleted source, inactive/mismatched exact version refuse history, replay and source", async () => {
  for (const mutation of ["current-inactive", "deleted", "version-inactive", "checksum", "revision", "documentId"]) {
    const f = await correctionFixture(), result = await f.service.correct(f.request, f.rowId, correctionInput()), a = result.attempts[0];
    const saved = f.original.documents().get(a.documentId!)!;
    if (mutation === "current-inactive") saved.document = { ...saved.document, status: "inactive" };
    else if (mutation === "deleted") f.original.documents().delete(a.documentId!);
    else if (mutation === "version-inactive") saved.versions[0] = { ...saved.versions[0], status: "inactive" };
    else if (mutation === "checksum") saved.versions[0] = { ...saved.versions[0], content: "tampered" };
    else if (mutation === "revision") saved.versions[0] = { ...saved.versions[0], revision: 2 };
    else saved.versions[0] = { ...saved.versions[0], documentId: "different-document" };
    await assert.rejects(f.service.detail(f.request, f.rowId, { enterpriseId: "enterprise-A" }));
    await assert.rejects(f.service.correct(f.request, f.rowId, correctionInput()));
    await assert.rejects(f.service.source(f.request, f.rowId, a.id, { enterpriseId: "enterprise-A" }));
  }
});
test("other actors/scopes and removed manage access cannot see or correct original row; original success is 409", async () => {
  const f = await correctionFixture(), other = { ...f.request, client: { id: "member-B" }, clientClaims: { ...f.request.clientClaims!, sub: "member-B" } } as ClientRequest;
  await assert.rejects(f.service.correct(other, f.rowId, correctionInput()), status(404));
  await assert.rejects(f.service.detail(other, f.rowId, { enterpriseId: "enterprise-A" }), status(404));
  await assert.rejects(f.service.detail(f.request, f.rowId, { enterpriseId: "enterprise-B" }), status(403));
  const original = await f.original.service.import(f.request, importInput());
  await assert.rejects(f.service.correct(f.request, original.rows[0].id, correctionInput()), status(409));
  f.denyManage(); await assert.rejects(f.service.correct(f.request, f.rowId, correctionInput()), status(403)); assert.equal(f.attempts().length, 0);
});
test("attempt audit/infrastructure errors propagate and roll back original knowledge plus metadata", async () => {
  const f = await correctionFixture(); f.failMetadata();
  await assert.rejects(f.service.correct(f.request, f.rowId, correctionInput()), /Attempt audit failed/);
  assert.equal(f.original.documents().size, 0); assert.equal(f.attempts().length, 0);
  assert.equal([...f.original.batches().values()][0].invalidRows, 1);
});
test("original owner exact-version/audit errors escape without fabricating a failed attempt", async () => {
  const f = await correctionFixture();
  f.owner.documentVersion = async () => { throw new Error("Original owner audit unavailable"); };
  await assert.rejects(f.service.correct(f.request, f.rowId, correctionInput()), /Original owner audit unavailable/);
  assert.equal(f.original.documents().size, 0); assert.equal(f.attempts().length, 0);
});
test("saved historical exact version remains source after title revision; producer exports actual serialized DTO", async () => {
  const f = await correctionFixture(), result = await f.service.correct(f.request, f.rowId, correctionInput()), a = result.attempts[0];
  f.original.reviseTitle(a.documentId!, "new title");
  const source = await f.service.source(f.request, f.rowId, a.id, { enterpriseId: "enterprise-A" });
  assert.equal(source.revision, 1); assert.equal(source.title, correctionInput().title); assert.equal(source.attemptId, a.id);
  const sample = await correctionProducerSample(); assert.equal(sample.result.attempts[0].checksum, catalogDigest(sample.source.content));
});
