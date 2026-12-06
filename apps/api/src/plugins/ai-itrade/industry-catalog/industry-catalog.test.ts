import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { BadRequestException, ConflictException, ForbiddenException } from "@nestjs/common";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { KnowledgeCsvError } from "../../aij-ai/knowledge-csv-parser";
import { parseKnowledgeCsvRows } from "../../aij-ai/knowledge-csv-parser";
import { CatalogListDto, importDto } from "./industry-catalog.dto";
import { catalogDigest } from "./industry-catalog.service";
import { INDUSTRIES, THEMES, type CatalogRow } from "./types";
import { catalogFieldsValid, normalizeCatalogField } from "./fields";
import { fixture, importInput } from "./test-fixture";
const request = fixture().request;
const csvInput = () => ({ enterpriseId: "enterprise-A", industry: "sample-industry-2", theme: "overseas-market", format: "csv", csv: "original-parser-input", idempotencyKey: "csv-key" });
const status = (code: number) => (e: unknown) => !!e && typeof e === "object" && "getStatus" in e && typeof e.getStatus === "function" && e.getStatus() === code;
const samples: { datasetVersion: string; synthetic: boolean; documents: { datasetVersion: string; industry: string; theme: string; documentCode: string; title: string; content: string }[] } =
  JSON.parse(readFileSync(resolve(__dirname, "../../../../../../fixtures/ai-itrade/industry-samples-v2026-12/samples.json"), "utf8"));

test("v2026.12 samples cover fixed industries/themes and pass original UTF-8, fields and CSV limits", () => {
  assert.deepEqual(INDUSTRIES.map(x => [x.id, x.name]), [["sample-industry-1", "新能源与便携储能"], ["sample-industry-2", "3C 消费电子"], ["sample-industry-3", "汽车零配件"]]);
  assert.equal(samples.datasetVersion, "v2026.12"); assert.equal(samples.synthetic, true); assert.equal(samples.documents.length, 9);
  assert.equal(new Set(samples.documents.map(x => x.documentCode)).size, 9);
  assert.equal(new Set(samples.documents.map(x => catalogDigest(x.content))).size, 9);
  for (const industry of INDUSTRIES) for (const theme of THEMES) {
    const selected = samples.documents.filter(x => x.industry === industry.id && x.theme === theme.id);
    assert.equal(selected.length, 1); const sample = selected[0];
    assert.equal(sample.datasetVersion, samples.datasetVersion);
    assert.match(sample.content, /合成/); assert.match(sample.content, /人工核对/); assert.match(sample.content, /datasetVersion=v2026\.12/);
    const fields = [sample.documentCode, sample.title, sample.content];
    assert.ok(catalogFieldsValid(fields)); assert.deepEqual(fields.map(normalizeCatalogField), fields);
    const input = { enterpriseId: "enterprise-A", industry: sample.industry, theme: sample.theme, format: "text", documentCode: sample.documentCode, title: sample.title, content: sample.content, idempotencyKey: sample.documentCode };
    assert.doesNotThrow(() => importDto(input));
    const csv = `documentCode,title,content\n${fields.map(value => `"${value.replaceAll('"', '""')}"`).join(",")}\n`;
    assert.deepEqual(parseKnowledgeCsvRows(csv), { headers: ["documentCode", "title", "content"], rows: [fields] });
    assert.doesNotThrow(() => importDto({ enterpriseId: input.enterpriseId, industry: input.industry, theme: input.theme, format: "csv", csv, idempotencyKey: `${sample.documentCode}-csv` }));
  }
});
test("new sample codes preserve prior source and original checksum deduplication without new versions", async () => {
  const f = fixture(), prior = await f.service.import(request, importInput());
  for (const sample of samples.documents) {
    const input = { enterpriseId: "enterprise-A", industry: sample.industry, theme: sample.theme, format: "text", documentCode: sample.documentCode, title: sample.title, content: sample.content, idempotencyKey: sample.documentCode };
    const batch = await f.service.import(request, input);
    assert.equal(batch.importedRows, 1); assert.equal(batch.rows[0].revision, 1);
    const saved = await f.service.source(request, batch.rows[0].id, { enterpriseId: "enterprise-A" });
    assert.equal(saved.documentCode, sample.documentCode); assert.equal(saved.title, sample.title); assert.equal(saved.content, sample.content);
    const replay = await f.service.import(request, input); assert.equal(replay.id, batch.id); assert.equal(replay.idempotentReplay, true);
    const duplicate = await f.service.import(request, { ...input, idempotencyKey: `${sample.documentCode}-again` });
    assert.equal(duplicate.status, "all_duplicate"); assert.equal(duplicate.rows[0].documentId, batch.rows[0].documentId); assert.equal(duplicate.rows[0].revision, 1);
  }
  assert.equal(f.creates(), 10);
  const original = await f.service.source(request, prior.rows[0].id, { enterpriseId: "enterprise-A" });
  assert.equal(original.documentCode, importInput().documentCode); assert.equal(original.title, importInput().title); assert.equal(original.content, importInput().content);
});

test("raw DTO rejects forged scope, invalid format, invalid Unicode, byte overflow and coercion", () => {
  for (const patch of [{ memberId: "forged" }, { workspaceId: "forged" }, { industry: "real-industry" }, { format: "pdf" }, { csv: "cross-format" }, { title: null }, { content: "\ud800" }, { content: "中".repeat(18000) }]) assert.throws(() => importDto({ ...importInput(), ...patch }), BadRequestException);
  for (const page of [true, [], " 1", "1.1", 0, 10001]) assert.throws(() => CatalogListDto.parse({ enterpriseId: "enterprise-A", page }), BadRequestException);
  assert.equal(CatalogListDto.parse({ enterpriseId: "enterprise-A", page: "2", pageSize: "20" }).page, 2);
  assert.equal(CatalogListDto.parse({ enterpriseId: "enterprise-A", page: "10000" }).page, 10000);
  assert.throws(() => importDto({ ...importInput(), title: "\ud800", content: "\udc00" }), BadRequestException);
  assert.throws(() => CatalogListDto.parse({ enterpriseId: "enterprise-A", pageSize: 100 }), BadRequestException);
});
test("actual import DTO -> service -> serializer produces private metadata and exact original version", async () => {
  const f = fixture(), batch = await f.service.import(request, importInput());
  assert.equal(batch.status, "succeeded"); assert.equal(batch.rows[0].revision, 1);
  assert.equal(batch.rows[0].checksum, catalogDigest(importInput().content));
  for (const key of ["content", "title", "documentCode", "memberId", "workspaceId", "idempotencyKey"]) assert.ok(!JSON.stringify(batch).includes(`"${key}"`));
  assert.deepEqual(f.seen[0], { action: "operate", selection: { enterpriseId: "enterprise-A", kind: "enterprise-knowledge", event: "enterprise-knowledge.import" } });
  const source = await f.service.source(request, batch.rows[0].id, { enterpriseId: "enterprise-A" });
  assert.equal(source.content, importInput().content); assert.equal(source.sourceState, "SAVED_VERSION");
});
test("same-key same-input replay preserves IDs, changed-input 409, repeated content does not create a version", async () => {
  const f = fixture(), a = await f.service.import(request, importInput()), replay = await f.service.import(request, importInput());
  assert.equal(replay.id, a.id); assert.equal(replay.idempotentReplay, true);
  await assert.rejects(f.service.import(request, { ...importInput(), title: "changed" }), status(409));
  const duplicate = await f.service.import(request, { ...importInput(), idempotencyKey: "key-2", documentCode: "other-code", title: "another title" });
  assert.equal(duplicate.status, "all_duplicate"); assert.equal(duplicate.rows[0].documentId, a.rows[0].documentId); assert.equal(f.creates(), 1);
});
test("CSV port structural rows support valid/invalid/duplicate statuses without a second parser", async () => {
  const f = fixture(); f.setRows([["sample-01", "合成", "  正文\r\n内容  "], ["illegal code", "合成", "invalid"], ["sample-03", "合成", "正文\n内容"]]);
  const b = await f.service.import(request, csvInput());
  assert.equal(b.status, "partial_failed"); assert.deepEqual(b.rows.map(r => r.status), ["imported", "invalid", "duplicate"]);
  assert.equal(b.rows[1].documentId, null); assert.equal(f.creates(), 1);
  f.setRows(Array.from({ length: 11 }, () => ["sample-01", "title", "body"]));
  await assert.rejects(f.service.import(request, { ...csvInput(), idempotencyKey: "too-many" }), status(400));
});
test("parser syntax -> 400; parser infrastructure, owner audit, metadata audit errors escape and rollback", async () => {
  const syntax = fixture(); syntax.failParser(new KnowledgeCsvError("malformed")); await assert.rejects(syntax.service.import(request, csvInput()), status(400));
  const parser = fixture(); parser.failParser(new Error("parser unavailable")); await assert.rejects(parser.service.import(request, csvInput()), /parser unavailable/);
  for (const kind of ["owner", "metadata"]) {
    const f = fixture(); f.setRows([["sample-01", "one", "one"], ["sample-02", "two", "two"]]);
    if (kind === "owner") f.failOwner(); else f.failMetadata();
    await assert.rejects(f.service.import(request, csvInput()), /audit/);
    assert.equal(f.documents().size, 0); assert.equal(f.batches().size, 0);
  }
});
test("source reads exact saved revision after edits and refuses current inactive/deleted/mismatched source", async () => {
  const f = fixture(), batch = await f.service.import(request, importInput()), row = batch.rows[0];
  let original = f.documents().get(row.documentId!)!;
  original.document = { ...original.document, title: "current title", content: "current content" };
  const saved = await f.service.source(request, row.id, { enterpriseId: "enterprise-A" }); assert.equal(saved.content, importInput().content); assert.equal(saved.title, importInput().title);
  original.document = { ...original.document, status: "inactive" };
  await assert.rejects(f.service.source(request, row.id, { enterpriseId: "enterprise-A" }), status(404));
  original = f.documents().get(row.documentId!)!;
  original.document = { ...original.document, status: "active" };
  const version = original.versions[0]; original.versions[0] = { ...version, content: "tampered" };
  await assert.rejects(f.service.source(request, row.id, { enterpriseId: "enterprise-A" }), status(409));
  original = f.documents().get(row.documentId!)!;
  original.versions[0] = { ...version, revision: 99 };
  await assert.rejects(f.service.source(request, row.id, { enterpriseId: "enterprise-A" }), status(404));
  f.documents().delete(row.documentId!); await assert.rejects(f.service.source(request, row.id, { enterpriseId: "enterprise-A" }), status(404));
});
test("anonymous and current Gate denial propagate; unknown rows/batches do not enumerate", async () => {
  const f = fixture(); assert.throws(() => f.service.list({} as ClientRequest, { enterpriseId: "enterprise-A" }), status(401));
  await assert.rejects(f.service.detail(request, "unknown", { enterpriseId: "enterprise-A" }), status(404));
  await assert.rejects(f.service.source(request, "unknown", { enterpriseId: "enterprise-A" }), status(404));
  f.deny(); await assert.rejects(f.service.import(request, importInput()), status(403)); assert.equal(f.creates(), 0);
});
test("all invalid rows produce failed batch without owner create; empty/nonempty pagination retains 20", async () => {
  const f = fixture(); f.setRows([["bad code", "title", "body"]]);
  const b = await f.service.import(request, csvInput()); assert.equal(b.status, "failed"); assert.equal(f.creates(), 0);
  const page = await f.service.list(request, { enterpriseId: "enterprise-A", page: 1 }); assert.equal(page.pageSize, 20); assert.equal(page.total, 1);
  assert.ok(!JSON.stringify(page).includes("idempotencyKey")); assert.ok(!JSON.stringify(page).includes("rows"));
  const empty = await f.service.list(request, { enterpriseId: "enterprise-A", page: 2 }); assert.equal(empty.total, 1); assert.equal(empty.items.length, 0);
  const stored = f.batches().get(b.id)!; assert.equal((stored.rows[0] as CatalogRow).errorCode, "INVALID_DOCUMENT_FIELDS");
});
test("query uses original query event and only maps current checksum to saved catalog provenance", async () => {
  const f = fixture(), b = await f.service.import(request, importInput()); f.searchable(b.rows[0].documentId!);
  const result = await f.service.query(request, { enterpriseId: "enterprise-A", query: "售后响应" });
  assert.equal(result.result, "EVIDENCE_FOUND"); assert.equal(result.items[0].rowId, b.rows[0].id); assert.equal(result.items[0].revision, 1);
  const events = f.seen.filter(x => x.action === "view"); assert.deepEqual(events.at(-1)?.selection, { enterpriseId: "enterprise-A", kind: "enterprise-knowledge", event: "enterprise-knowledge.query" });
  const original = f.documents().get(b.rows[0].documentId!)!; original.document = { ...original.document, content: "changed" };
  assert.equal((await f.service.query(request, { enterpriseId: "enterprise-A", query: "售后响应" })).result, "REFUSED");
});
test("title-only revision excludes old search reference while immutable v1 source remains exact", async () => {
  const f = fixture(), v1 = await f.service.import(request, importInput()), row = v1.rows[0];
  f.reviseTitle(row.documentId!, "v2 new title"); f.searchable(row.documentId!);
  const result = await f.service.query(request, { enterpriseId: "enterprise-A", query: "售后响应" });
  assert.deepEqual(result, { items: [], result: "REFUSED" });
  const source = await f.service.source(request, row.id, { enterpriseId: "enterprise-A" });
  assert.equal(source.revision, 1); assert.equal(source.title, importInput().title);
  const v2 = await f.service.import(request, { ...importInput(), idempotencyKey: "v2-reference" });
  assert.equal(v2.rows[0].status, "duplicate"); assert.equal(v2.rows[0].revision, 2);
  // A later v1 batch timestamp must not hide the valid v2 association in repository lookup.
  f.batches().set(v1.id, { ...f.batches().get(v1.id)!, createdAt: "2026-11-30T12:02:00.000Z" });
  const current = await f.service.query(request, { enterpriseId: "enterprise-A", query: "售后响应" });
  assert.equal(current.items.length, 1); assert.equal(current.items[0].revision, 2); assert.equal(current.items[0].title, "v2 new title");
  const currentSource = await f.service.source(request, current.items[0].rowId, { enterpriseId: "enterprise-A" });
  assert.equal(currentSource.revision, current.items[0].revision); assert.equal(currentSource.title, current.items[0].title);
});
test("current revision admission propagates permission, audit, DB and unrelated conflict failures", async () => {
  const failures = [new ForbiddenException("query permission revoked"), new Error("owner audit failed"), new Error("DB unavailable"),
    new ConflictException("OTHER_CONFLICT"), new Error("SOURCE_CHANGED")];
  for (const error of failures) {
    const f = fixture(), b = await f.service.import(request, importInput()); f.searchable(b.rows[0].documentId!);
    f.owner.selectedSourceMetadata = async () => { throw error; };
    await assert.rejects(f.service.query(request, { enterpriseId: "enterprise-A", query: "售后响应" }), e => e === error);
  }
});
