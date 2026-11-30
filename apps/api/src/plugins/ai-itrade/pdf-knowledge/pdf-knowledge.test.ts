import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { BadRequestException, ForbiddenException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { PdfKnowledgeController } from "./pdf-knowledge.controller";
import { PdfKnowledgeService } from "./pdf-knowledge.service";
import { PdfKnowledgeParser } from "./pdf-parser";
import { PdfCreateDto, PdfListDto, pdfImportId, pdfInput } from "./pdf-knowledge.dto";
import { pdfKnowledgeContractSamples } from "./contract-sample";
import type { PdfKnowledgeOwner, PdfOwnerContext, PdfPrepared } from "./owner.port";
import type { PdfImport } from "./types";
import { ITRADE_ENTRY_AUDIT } from "../entry-audit";
import { createHash } from "node:crypto";
import PDFDocument from "pdfkit";
const input = { enterpriseId: "enterprise-A", fileAssetId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", documentCode: "test-pdf", title: "合成PDF", idempotencyKey: "stable-key" };
const request = { client: { id: "member-A" }, clientClaims: { sub: "member-A", sessionId: "session-A", tokenVersion: 1 },
  headers: { origin: "http://localhost:3655", "sec-fetch-site": "same-origin" } } as unknown as ClientRequest;
test("strict DTO rejects body text, scope/actor/rights fields, null, arrays and malformed identifiers", () => {
  assert.equal(pdfInput(PdfCreateDto, { ...input, title: " 合成PDF " }).title, input.title);
  assert.deepEqual({ ...pdfInput(PdfListDto, { enterpriseId: "enterprise-A", page: "2" }) }, { enterpriseId: "enterprise-A", page: 2, pageSize: 20 });
  for (const key of ["content", "bytes", "pages", "checksum", "workspaceId", "memberId", "parserVersion", "role", "__proto__", "constructor"]) {
    assert.throws(() => pdfInput(PdfCreateDto, { ...input, [key]: "forged" }), BadRequestException);
  }
  for (const patch of [{ title: " " }, { enterpriseId: "enterprise-A\n" }, { fileAssetId: "cuid-document-id" }, { fileAssetId: input.fileAssetId + "\n" },
    { idempotencyKey: "key\n" }, { title: null }, { title: "🚀".repeat(100) }, { title: "\ud800" }]) assert.throws(() => pdfInput(PdfCreateDto, { ...input, ...patch }), BadRequestException);
  for (const patch of [{ pageSize: 101 }, { page: [1] }, { page: true }, { page: "1e2" }, { page: "1.0" }]) {
    assert.throws(() => pdfInput(PdfListDto, { enterpriseId: "enterprise-A", ...patch }), BadRequestException);
  }
  assert.throws(() => pdfImportId("csyntheticdocument000000001"), BadRequestException);
});
test("actual Controller serialization supplies nonempty/empty/paginated/detail/source/error samples", async () => {
  const samples = await pdfKnowledgeContractSamples();
  assert.equal(samples.nonEmpty.items.length, 1); assert.deepEqual(samples.empty, { items: [], total: 0, page: 1, pageSize: 20 });
  assert.equal(samples.paginated.page, 2); assert.equal(samples.paginated.total, 21); assert.equal(samples.paginated.items.length, 1);
  assert.equal(samples.source.documentId, samples.created.documentId); assert.equal(samples.source.sourceRevision, 1);
  assert.equal(samples.source.content.slice(samples.source.pages[1].start, samples.source.pages[1].end), "Synthetic invoice. Total USD 120.");
  assert.equal(samples.error.status, 400);
});
test("owner is mandatory; session and browser origin are never bypassed", () => {
  const service = new PdfKnowledgeService(new PdfKnowledgeParser());
  assert.throws(() => service.list({} as ClientRequest, { enterpriseId: "enterprise-A" }), UnauthorizedException);
  assert.throws(() => service.list(request, { enterpriseId: "enterprise-A" }), ServiceUnavailableException);
  const controller = new PdfKnowledgeController(service, new ConfigService({ webUrl: "http://localhost:3655" }));
  assert.throws(() => controller.create({ ...request, headers: { origin: "https://forged.invalid" } } as ClientRequest, input), ForbiddenException);
  assert.deepEqual(Reflect.getMetadata(ITRADE_ENTRY_AUDIT, controller.create), { kind: "enterprise-knowledge", action: "operate", event: "enterprise-knowledge.pdf-import" });
});
test("simulated owner: trusted prepare -> real parser outside transaction -> commit recheck and read delegation", async () => {
  // Port test only: DOES NOT assert DB/HTTP/Gate acceptance. Real root acceptance is coordinator-owned.
  const pdf = new PDFDocument(), chunks: Buffer[] = [];
  const done = new Promise<Buffer>(resolve => { pdf.on("data", b => chunks.push(b)); pdf.on("end", () => resolve(Buffer.concat(chunks))); });
  pdf.text("Original bytes only."); pdf.end(); const bytes = await done;
  const file = { id: input.fileAssetId, originalName: "synthetic.pdf", mimeType: "application/pdf", size: bytes.length, checksum: createHash("sha256").update(bytes).digest("hex") };
  const prepared: PdfPrepared = { kind: "prepared", input, bytes, file, projectId: "project-A", enterpriseId: "enterprise-A", workspaceId: "workspace-A", memberId: "member-A" };
  const calls: string[] = []; let rejected = false, replay = false;
  const expectedContext = (c: PdfOwnerContext) => { assert.equal(c.request, request); assert.equal(c.enterpriseId, input.enterpriseId); assert.deepEqual(c.claims, request.clientClaims); };
  const result = { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" } as PdfImport;
  const owner: PdfKnowledgeOwner = {
    async prepare(c) { expectedContext(c); calls.push("prepare-completed"); return replay ? { kind: "replay", result } : prepared; },
    async commit(c, p, extraction) { expectedContext(c); calls.push("commit-recheck"); assert.equal(p, prepared);
      assert.equal(extraction.content, "Original bytes only."); if (rejected) throw new ForbiddenException(); return result; },
    async list(c, q) { expectedContext(c); calls.push("list"); assert.deepEqual(q, { page: 1, pageSize: 20 }); return { items: [], total: 0, ...q }; },
    async read(c) { expectedContext(c); calls.push("read"); if (rejected) throw new ForbiddenException(); return result; },
    async source(c) { expectedContext(c); calls.push("source"); throw new ForbiddenException(); },
  };
  const service = new PdfKnowledgeService(new PdfKnowledgeParser(), owner);
  assert.equal(await service.create(request, input), result); assert.deepEqual(calls, ["prepare-completed", "commit-recheck"]);
  rejected = true; await assert.rejects(service.create(request, input), ForbiddenException);
  await assert.rejects(service.read(request, result.id, { enterpriseId: input.enterpriseId }), ForbiddenException);
  await assert.rejects(service.source(request, result.id, { enterpriseId: input.enterpriseId }), ForbiddenException);
  await service.list(request, { enterpriseId: input.enterpriseId });
  replay = true; const before = calls.length; assert.equal(await service.create(request, input), result);
  assert.deepEqual(calls.slice(before), ["prepare-completed"]);
  prepared.bytes[0] = 0;
  replay = false; await assert.rejects(service.create(request, input), error => (error as { code: string }).code === "PDF_INVALID_FILE");
});
