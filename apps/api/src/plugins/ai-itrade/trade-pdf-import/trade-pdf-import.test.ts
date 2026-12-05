import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { BadRequestException, ConflictException, ForbiddenException, HttpException, NotFoundException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import type { ArgumentsHost, ExecutionContext, CallHandler } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import PDFDocument from "pdfkit";
import { of, lastValueFrom } from "rxjs";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import { TransformInterceptor } from "../../../common/interceptors/transform.interceptor";
import { PdfKnowledgeParser, PDF_PARSER_VERSION } from "../pdf-knowledge/pdf-parser";
import { PdfRejection } from "../pdf-knowledge/pdf-error";
import type { PdfExtraction, PdfLimits } from "../pdf-knowledge/types";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { TradePdfImportService } from "./trade-pdf-import.service";
import { TradePdfImportController } from "./trade-pdf-import.controller";
import { TradePdfCreateDto, TradePdfEnterpriseDto, TradePdfListDto, TradePdfPreviewDto, tradePdfImportId, tradePdfInput } from "./trade-pdf-import.dto";
import { serializeTradePdfDetail, serializeTradePdfSummary, tradePdfHash, tradePdfLimits, validateTradePdfExtraction } from "./serializer";
import type { TradePdfOwner, TradePdfPrepared } from "./owner.port";
import type { TradePdfCreateInput, TradePdfStoredSource } from "./types";
import samples from "./contract-samples.json";

async function syntheticPdf(pages: readonly string[], options: PDFKit.PDFDocumentOptions = {}): Promise<Buffer> {
  const doc = new PDFDocument({ compress: true, ...options }), chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => chunks.push(chunk)); doc.on("end", () => resolve(Buffer.concat(chunks))); doc.on("error", reject);
  });
  pages.forEach((text, i) => { if (i) doc.addPage(); if (text) doc.text(text); }); doc.end(); return done;
}
const extraction = (content = "Saved source 😀"): PdfExtraction => ({ content, pages: [{ page: 1, start: 0, end: content.length }], pageCount: 1, parserVersion: PDF_PARSER_VERSION });
class ParserDouble extends PdfKnowledgeParser {
  calls = 0;
  parse: (bytes: Uint8Array, limits?: Partial<PdfLimits>) => Promise<PdfExtraction> = async () => extraction();
  override extractTrade(bytes: Uint8Array, limits?: Partial<PdfLimits>) { this.calls++; return this.parse(bytes, limits); }
}
const request = () => ({ headers: { origin: "http://localhost:3655" }, client: { id: "member-1", email: null, nickname: "Synthetic" },
  clientClaims: { sub: "member-1", sessionId: "session-1", tokenVersion: 1 }, correlationId: "b17-test" }) as ClientRequest;
const query = { enterpriseId: "enterprise-1" };
const previewInput = { ...query, fileAssetId: "file-1", documentType: "contract" as const };
function fixture(parser: PdfKnowledgeParser = new ParserDouble(), initialBytes: Buffer = Buffer.from("%PDF-owner-unit-double")) {
  const req = request();
  let bytes = initialBytes, authorized = true, fileQualified = true, auditWorks = true, writes = 0, prepares = 0, commits = 0;
  let limits: Partial<PdfLimits> = {}, latestManualText = "A later manual source must never leak";
  const rows = new Map<string, TradePdfStoredSource>(), keys = new Map<string, { fingerprint: string; id: string }>();
  const current = () => {
    if (!authorized) throw new ForbiddenException();
    if (!fileQualified) throw new NotFoundException({ code: "FILE_UNAVAILABLE" });
    if (req.clientClaims?.sessionId !== "session-1" || req.clientClaims.tokenVersion !== 1) throw new UnauthorizedException();
  };
  const originalSource = (id: string) => { current(); const value = rows.get(id); if (!value) throw new NotFoundException(); return structuredClone(value); };
  // Explicit unit owner double. Models the root port contract; proves no real DB transaction/audit behavior.
  const owner: TradePdfOwner = {
    async prepare(r, input) {
      assert.equal(r, req); current(); prepares++;
      return { input, identity: { claims: { ...req.clientClaims! }, projectId: "project-1", enterpriseId: input.enterpriseId, workspaceId: "workspace-1", memberId: "member-1", synthetic: true },
        file: { id: input.fileAssetId, originalName: "synthetic.pdf", mimeType: "application/pdf", size: bytes.length, checksum: tradePdfHash(bytes) }, bytes, limits };
    },
    async commit(r, prepared, result) {
      assert.equal(r, req); current(); commits++;
      if (prepared.file.checksum !== tradePdfHash(bytes)) throw new ConflictException();
      const input = prepared.input as TradePdfCreateInput, fingerprint = JSON.stringify([input.enterpriseId, input.fileAssetId, input.documentType, input.expectedChecksum]);
      const previous = keys.get(input.idempotencyKey);
      if (previous) {
        if (previous.fingerprint !== fingerprint) throw new ConflictException();
        return { ...originalSource(previous.id), idempotentReplay: true };
      }
      // This is only a model of the owner boundary. Actual atomicity is a root integration requirement.
      if (!auditWorks) throw new ServiceUnavailableException();
      const id = "import-" + (writes + 1);
      const row: TradePdfStoredSource = { ...result, id, recordId: "record-" + (writes + 1), enterpriseId: input.enterpriseId,
        sourceRevision: 1, documentType: input.documentType, file: prepared.file, createdAt: "2026-12-01T00:00:00.000Z", synthetic: true, idempotentReplay: false };
      rows.set(id, structuredClone(row)); keys.set(input.idempotencyKey, { fingerprint, id }); writes++; return row;
    },
    async list(r, input) { assert.equal(r, req); current(); return { items: [...rows.values()].map(v => originalSource(v.id)).slice((input.page - 1) * input.pageSize, input.page * input.pageSize), total: rows.size, page: input.page, pageSize: input.pageSize }; },
    async read(r, id) { assert.equal(r, req); return originalSource(id); },
    async source(r, id) { assert.equal(r, req); return originalSource(id); },
  };
  return { req, owner, parser, service: new TradePdfImportService(parser, owner), rows,
    input: () => ({ ...previewInput, expectedChecksum: tradePdfHash(bytes), idempotencyKey: "retry-1" }),
    revoke: () => { authorized = false; }, revokeFile: () => { fileQualified = false; }, failAudit: () => { auditWorks = false; },
    setBytes: (v: Buffer) => { bytes = v; }, setLimits: (v: Partial<PdfLimits>) => { limits = v; },
    editManual: (v: string) => { latestManualText = v; }, stats: () => ({ writes, prepares, commits, latestManualText }) };
}
const pdfCode = (code: string) => (e: unknown) => e instanceof PdfRejection && e.code === code;
const status = (n: number) => (e: unknown) => e instanceof HttpException && e.getStatus() === n;

test("DTO accepts original types/stable IDs and rejects caller text, actor, project, source and page authority", () => {
  for (const documentType of ["contract", "invoice", "packing-list", "customs", "other"]) assert.equal(tradePdfInput(TradePdfPreviewDto, { ...previewInput, documentType }).documentType, documentType);
  assert.equal(tradePdfInput(TradePdfListDto, query).pageSize, 20);
  assert.equal(tradePdfInput(TradePdfListDto, { ...query, page: "3", pageSize: "5" }).page, 3);
  for (const extra of [{ text: "injected" }, { content: "injected" }, { actorMemberId: "m" }, { projectId: "p" }, { workspaceId: "w" },
    { pages: [] }, { pageCount: 1 }, { sourceRevision: 3 }, { synthetic: false }, { idempotentReplay: true }, { checksum: "fake" }]) {
    assert.throws(() => tradePdfInput(TradePdfPreviewDto, { ...previewInput, ...extra }), BadRequestException);
  }
  for (const value of [null, [], {}, { ...previewInput, documentType: "unknown" }, { ...previewInput, enterpriseId: "enterprise\n" }, { ...previewInput, fileAssetId: ["file"] }]) assert.throws(() => tradePdfInput(TradePdfPreviewDto, value), BadRequestException);
  for (const page of ["0", "01", "-1", "1.1", "1e2", " 1", "1\n", 1, ["1"], null]) assert.throws(() => tradePdfInput(TradePdfListDto, { ...query, page }), BadRequestException);
  assert.throws(() => tradePdfInput(TradePdfListDto, { ...query, pageSize: "101" }), BadRequestException);
  assert.throws(() => tradePdfInput(TradePdfEnterpriseDto, { ...query, page: "1" }), BadRequestException);
  assert.throws(() => tradePdfInput(TradePdfCreateDto, { ...previewInput, expectedChecksum: "A".repeat(64), idempotencyKey: "k" }), BadRequestException);
  assert.throws(() => tradePdfImportId("bad\n"), BadRequestException);
});

test("UTF16 coverage: astral characters, blank pages and gaps match exact immutable content", () => {
  const value = { ...extraction("A😀\n\n\n\nB"), pageCount: 3, pages: [{ page: 1, start: 0, end: 3 }, { page: 2, start: 5, end: 5 }, { page: 3, start: 7, end: 8 }] };
  validateTradePdfExtraction(value);
  for (const patch of [ { pageCount: 2 }, { parserVersion: "other" }, { content: " " }, { content: "\ud800" },
    { pages: [{ page: 1, start: 0, end: 2 }, ...value.pages.slice(1)] },
    { pages: [{ ...value.pages[0], end: 1 }, ...value.pages.slice(1)] },
    { pages: [{ ...value.pages[0], start: 1 }, ...value.pages.slice(1)] },
    { pages: [...value.pages.slice(0, 2), { page: 3, start: 7, end: 7 }] },
    { pages: [...value.pages.slice(0, 2), { page: 3, start: 4, end: 8 }] },
    { pages: [{ ...value.pages[0], page: 2 }, ...value.pages.slice(1)] } ]) assert.throws(() => validateTradePdfExtraction({ ...value, ...patch }), ServiceUnavailableException);
  validateTradePdfExtraction(extraction("x".repeat(6000)));
  validateTradePdfExtraction(extraction("中".repeat(60000)));
  assert.throws(() => validateTradePdfExtraction(extraction("中".repeat(60001))), ServiceUnavailableException);
  assert.throws(() => validateTradePdfExtraction(extraction("x".repeat(60001))), ServiceUnavailableException);
  assert.throws(() => validateTradePdfExtraction(extraction("中".repeat(2001)), { maxContentBytes: 6000 }), ServiceUnavailableException);
  assert.deepEqual(tradePdfLimits({ maxBytes: 100, maxPages: 2, maxCharacters: 50000, maxContentBytes: 64000 }), { maxBytes: 100, maxPages: 2, maxCharacters: 50000, maxContentBytes: 64000 });
  assert.deepEqual(tradePdfLimits({ maxCharacters: 100000, maxContentBytes: 300000 }), { maxBytes: 5242880, maxPages: 20, maxCharacters: 60000, maxContentBytes: 180000 });
  assert.throws(() => tradePdfLimits({ maxPages: 0 }), ServiceUnavailableException);
});

test("real parser -> service -> original global success serializer: PDF bytes and sourceRevision reach consumer wire", async () => {
  const bytes = await syntheticPdf(["Synthetic trade contract B17", "Invoice amount USD 1250"]), f = fixture(new PdfKnowledgeParser(), bytes);
  const preview = await f.service.preview(f.req, previewInput);
  assert.equal(preview.content, samples.preview.content); assert.deepEqual(preview.pages, samples.preview.pages);
  assert.equal(preview.file.checksum, tradePdfHash(bytes)); assert.equal(preview.pageCount, 2);
  assert.equal(f.stats().prepares, 2); assert.equal(f.stats().commits, 0); assert.equal(f.stats().writes, 0);
  const detail = await f.service.create(f.req, f.input());
  assert.equal(detail.content, preview.content); assert.equal(detail.sourceRevision, 1); assert.equal(detail.file.id, previewInput.fileAssetId);
  const wire = await lastValueFrom(new TransformInterceptor().intercept({} as ExecutionContext, { handle: () => of(detail) } as CallHandler));
  assert.deepEqual(wire, { success: true, data: detail, message: "ok" });
  assert.equal("contentChecksum" in detail, false); assert.equal("projectId" in detail, false);
  const read = await f.service.read(f.req, detail.id, query); assert.equal("content" in read, false);
  assert.deepEqual((await f.service.list(f.req, { ...query, page: "1", pageSize: "5" })).items, [read]);
});

test("real PDF parser rejects damaged/encrypted/scanned/overpage and multibyte UTF8 limits without truncation", async () => {
  const cases: [Buffer, string][] = [[Buffer.from("%PDF-1.7\nbroken"), "PDF_DAMAGED"],
    [await syntheticPdf(["" ]), "PDF_NO_TEXT"], [await syntheticPdf(["secret"], { userPassword: "secret", ownerPassword: "owner" }), "PDF_ENCRYPTED"],
    [await syntheticPdf(Array.from({ length: 21 }, () => "Page")), "PDF_PAGE_LIMIT"],
    [await syntheticPdf(["é".repeat(3001)]), "PDF_CONTENT_BYTES_LIMIT"]];
  for (const [bytes, code] of cases) { const f = fixture(new PdfKnowledgeParser(), bytes); f.setLimits({ maxContentBytes: 6000 }); await assert.rejects(f.service.create(f.req, f.input()), pdfCode(code)); assert.equal(f.stats().writes, 0); }
});
test("long Chinese exact source survives extraction validation, original persistence port and source readback with page positions", async () => {
  const first = "合成贸易".repeat(7499) + "😀", second = "发票原文".repeat(7500), content = first + "\n\n" + second;
  assert.equal(content.length, 60_000);
  assert.equal(Buffer.byteLength(content, "utf8"), 179_994);
  const parsed = { ...extraction(content), pageCount: 2, pages: [{ page: 1, start: 0, end: first.length }, { page: 2, start: first.length + 2, end: content.length }] };
  const parser = new ParserDouble(); parser.parse = async (_bytes, limits) => { assert.equal(limits?.maxContentBytes, 180_000); return parsed; };
  const state = fixture(parser), preview = await state.service.preview(state.req, previewInput);
  const created = await state.service.create(state.req, state.input());
  assert.equal(created.content, content);
  assert.deepEqual(created.pages, preview.pages);
  assert.equal((await state.service.source(state.req, created.id, query)).content.slice(created.pages[1].start), second);
  assert.equal(state.rows.get(created.id)?.contentChecksum, tradePdfHash(content));
  const corrupted = { ...parsed, pages: [{ page: 1, start: 0, end: first.length - 1 }, parsed.pages[1]] };
  assert.throws(() => validateTradePdfExtraction(corrupted), ServiceUnavailableException);
  validateTradePdfExtraction(extraction("中".repeat(60_000)));
  assert.throws(() => validateTradePdfExtraction(extraction("中".repeat(60_000)), { maxContentBytes: 179_999 }), ServiceUnavailableException);
});

test("real shared parser admission preserves original PDF_BUSY code", async () => {
  const f = fixture(new PdfKnowledgeParser(), await syntheticPdf(["concurrent page"]));
  const results = await Promise.allSettled(Array.from({ length: 3 }, () => f.service.preview(f.req, previewInput)));
  assert.equal(results.filter(r => r.status === "fulfilled").length, 2);
  const rejected = results.find(r => r.status === "rejected") as PromiseRejectedResult;
  assert.equal((rejected.reason as HttpException).getStatus(), 429);
  assert.equal(((rejected.reason as HttpException).getResponse() as { code: string }).code, "PDF_BUSY");
});

test("unit owner: create reextracts original bytes each time, idempotent replay retains original record and conflicts on type/checksum", async () => {
  const parser = new ParserDouble(), f = fixture(parser);
  const first = await f.service.create(f.req, f.input()), replay = await f.service.create(f.req, f.input());
  assert.equal(replay.recordId, first.recordId); assert.equal(replay.idempotentReplay, true); assert.equal(parser.calls, 2); assert.equal(f.stats().writes, 1);
  await assert.rejects(f.service.create(f.req, { ...f.input(), documentType: "invoice" }), ConflictException);
  f.setBytes(Buffer.from("%PDF-changed-original")); await assert.rejects(f.service.create(f.req, f.input()), ConflictException);
  await assert.rejects(f.service.create(f.req, { ...f.input(), expectedChecksum: "0".repeat(64) }), ConflictException);
  assert.equal(f.stats().writes, 1);
});

test("unit owner: stored JSONB property order does not change valid page ranges", async () => {
  const f = fixture(), commit = f.owner.commit;
  f.owner.commit = async (...args) => {
    const stored = await commit(...args);
    return { ...stored, pages: stored.pages.map(p => ({ end: p.end, page: p.page, start: p.start })) };
  };
  assert.equal((await f.service.create(f.req, f.input())).sourceRevision, 1);
});

test("unit owner: preparation is copied and final commit cannot substitute another enterprise/file/text", async () => {
  for (const corrupt of ["enterprise", "file", "text"] as const) {
    const parser = new ParserDouble(), f = fixture(parser), commit = f.owner.commit, prepare = f.owner.prepare;
    let originalBytes: Uint8Array;
    f.owner.prepare = async (...args) => { const value = await prepare(...args); originalBytes = value.bytes; return value; };
    parser.parse = async bytes => { assert.notEqual(bytes.buffer, originalBytes.buffer); return extraction(); };
    f.owner.commit = async (...args) => {
      assert.equal(Object.isFrozen(args[1]), true); assert.equal(Object.isFrozen(args[1].identity.claims), true);
      assert.equal(Object.isFrozen(args[2].pages[0]), true);
      const stored = await commit(...args);
      return corrupt === "enterprise" ? { ...stored, enterpriseId: "other" } : corrupt === "file"
        ? { ...stored, file: { ...stored.file, id: "other" } } : { ...stored, content: "substitute", contentChecksum: tradePdfHash("substitute") };
    };
    // Service fails closed. Root must validate inside its transaction before committing; this double
    // cannot prove that a broken real owner rolls back after returning an invalid result.
    await assert.rejects(f.service.create(f.req, f.input()), ServiceUnavailableException);
  }
});

test("unit owner: source/read/list always use exact saved version and detect stored source/checksum/range corruption", async () => {
  const f = fixture(), detail = await f.service.create(f.req, f.input());
  f.editManual("Newest manual version"); assert.notEqual(f.stats().latestManualText, detail.content);
  assert.equal((await f.service.source(f.req, detail.id, query)).content, detail.content);
  const saved = structuredClone(f.rows.get(detail.id)!);
  for (const corrupt of [{ content: "Newest manual version" }, { contentChecksum: "0".repeat(64) }, { pages: [{ page: 1, start: 0, end: 1 }] }, { parserVersion: "unknown" }]) {
    f.rows.set(detail.id, { ...saved, ...corrupt });
    await assert.rejects(f.service.source(f.req, detail.id, query), ServiceUnavailableException);
    await assert.rejects(f.service.read(f.req, detail.id, query), ServiceUnavailableException);
    await assert.rejects(f.service.list(f.req, query), ServiceUnavailableException);
  }
});

test("unit owner: current authorization and independent file qualification reject every historical/replay operation", async () => {
  for (const revoke of ["revoke", "revokeFile"] as const) {
    const f = fixture(), detail = await f.service.create(f.req, f.input()); f[revoke]();
    for (const operation of [() => f.service.source(f.req, detail.id, query), () => f.service.read(f.req, detail.id, query),
      () => f.service.list(f.req, query), () => f.service.create(f.req, f.input()), () => f.service.preview(f.req, previewInput)]) await assert.rejects(operation(), status(revoke === "revoke" ? 403 : 404));
  }
});

test("unit owner: late parser after revocation or changed bytes cannot save or disclose preview", async () => {
  for (const action of ["create", "preview"] as const) {
    for (const revoke of ["revoke", "revokeFile"] as const) {
      const parser = new ParserDouble(), f = fixture(parser); parser.parse = async () => { f[revoke](); return extraction(); };
      await assert.rejects(f.service[action](f.req, action === "create" ? f.input() : previewInput), status(revoke === "revoke" ? 403 : 404));
      assert.equal(f.stats().writes, 0);
    }
    const parser = new ParserDouble(), f = fixture(parser); parser.parse = async () => { f.setBytes(Buffer.from("%PDF-new-bytes")); return extraction(); };
    await assert.rejects(f.service[action](f.req, action === "create" ? f.input() : previewInput), ConflictException); assert.equal(f.stats().writes, 0);
  }
});

test("unit owner: audit rejection returns no import, malformed scope/parser fails closed, bytes and owner lower limits are enforced", async () => {
  const f = fixture(); f.failAudit(); await assert.rejects(f.service.create(f.req, f.input()), ServiceUnavailableException); assert.equal(f.stats().writes, 0);
  const missing = new TradePdfImportService(new ParserDouble()); await assert.rejects(missing.preview(request(), previewInput), ServiceUnavailableException);
  const anonymous = request(); delete anonymous.clientClaims; await assert.rejects(missing.preview(anonymous, previewInput), UnauthorizedException);
  for (const patch of [{ identity: { claims: { sub: "wrong" } } }, { file: { id: "wrong" } }]) {
    const f = fixture(), original = f.owner.prepare; f.owner.prepare = async (r, input) => ({ ...await original(r, input), ...patch }) as TradePdfPrepared;
    await assert.rejects(f.service.create(f.req, f.input()), ServiceUnavailableException);
  }
  const lower = fixture(); lower.setLimits({ maxBytes: 1 }); await assert.rejects(lower.service.create(lower.req, lower.input()), pdfCode("PDF_BYTES_LIMIT"));
  const tooLarge = fixture(new ParserDouble(), Buffer.alloc(5 * 1024 * 1024 + 1)); await assert.rejects(tooLarge.service.create(tooLarge.req, tooLarge.input()), pdfCode("PDF_BYTES_LIMIT"));
  const invalid = fixture(new ParserDouble(), Buffer.from("not a PDF")); await assert.rejects(invalid.service.create(invalid.req, invalid.input()), pdfCode("PDF_INVALID_FILE"));
  const parser = new ParserDouble(), malformed = fixture(parser); parser.parse = async () => ({ ...extraction(), pages: [] });
  await assert.rejects(malformed.service.create(malformed.req, malformed.input()), ServiceUnavailableException); assert.equal(malformed.stats().commits, 0);
});

test("original controller browser-origin check, route and audit metadata stay on original guards", async () => {
  const f = fixture(), controller = new TradePdfImportController(f.service, new ConfigService({ webUrl: "http://localhost:3655" }));
  const req = request(); req.headers.origin = "https://foreign.invalid";
  assert.throws(() => controller.create(req, f.input()), ForbiddenException); assert.throws(() => controller.preview(req, previewInput), ForbiddenException);
  assert.equal(Reflect.getMetadata("path", TradePdfImportController), "client/ai-itrade/trade-pdf-imports");
  assert.equal(Reflect.getMetadata("itrade:entry-audit", controller.create).kind, "trade-document");
  assert.equal(Reflect.getMetadata("itrade:entry-audit", controller.preview).action, "view");
  assert.equal((Reflect.getMetadata("__guards__", TradePdfImportController) as unknown[]).length, 3);
});

test("real serializers reject corrupt metadata and expose no internal owner values", () => {
  const value = { ...samples.detail, contentChecksum: tradePdfHash(samples.detail.content) } as TradePdfStoredSource;
  assert.deepEqual(serializeTradePdfDetail(value), samples.detail); assert.deepEqual(serializeTradePdfSummary(value), samples.summary);
  for (const patch of [{ sourceRevision: 0 }, { synthetic: "true" }, { createdAt: "yesterday" }, { enterpriseId: "bad\n" },
    { createdAt: "2026-02-31T00:00:00.000Z" }, { file: { ...value.file, checksum: "bad" } }]) assert.throws(() => serializeTradePdfDetail({ ...value, ...patch } as TradePdfStoredSource), ServiceUnavailableException);
});

export async function originalErrorSample(error: HttpException) {
  let body = ""; const headers: Record<string, string> = {};
  const response = { statusCode: 0, setHeader(k: string, v: string) { headers[k] = v; }, end(v: string) { body = v; } };
  const host = { switchToHttp: () => ({ getResponse: () => response, getRequest: () => ({ correlationId: "b17-contract-sample" }) }) } as unknown as ArgumentsHost;
  await new ITradeExceptionFilter().catch(error, host); return { status: response.statusCode, headers, body: JSON.parse(body) as unknown };
}
test("original exception serializer preserves PDF codes and safe 401/403/404/409/503 envelopes", async () => {
  for (const [error, code] of [[new UnauthorizedException(), "SESSION_REQUIRED"], [new ForbiddenException(), "ACCESS_DENIED"],
    [new NotFoundException({ code: "FILE_UNAVAILABLE" }), "FILE_UNAVAILABLE"], [new ConflictException(), "VERSION_CONFLICT"],
    [new ServiceUnavailableException({ code: "PDF_OWNER_UNAVAILABLE" }), "PDF_OWNER_UNAVAILABLE"], [new PdfRejection("PDF_CONTENT_BYTES_LIMIT"), "PDF_CONTENT_BYTES_LIMIT"],
    [new HttpException({ code: "PDF_BUSY" }, 429), "PDF_BUSY"]] as const) {
    const wire = await originalErrorSample(error); assert.equal(wire.status, error.getStatus());
    assert.deepEqual(wire.body, { success: false, data: null, message: code, error: { code, message: code, correlationId: "b17-contract-sample" } });
    assert.equal(wire.headers["Cache-Control"], "private, no-store");
  }
});
