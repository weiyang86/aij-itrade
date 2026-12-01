import "reflect-metadata";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { ServerResponse } from "node:http";
import { ConflictException, ForbiddenException, HttpException, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import test from "node:test";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessAccess, BusinessScope } from "../trade-documents/types";
import { TradeReportsService } from "../trade-reports/trade-reports.service";
import { canonicalJson, evidenceSha256 } from "./canonical";
import { generateEvidenceContractSamples } from "./generate-contract-samples";
import type { TradePdfEvidenceOwner } from "./owner.port";
import { buildTradePdfEvidence, serializeTradePdfEvidence, serializeTradePdfEvidenceManifest } from "./serializer";
import { evidenceFixture } from "./test-fixture";
import { parseEvidenceSelectors } from "./trade-pdf-evidence.dto";
import { TradePdfEvidenceController } from "./trade-pdf-evidence.controller";
import { TradePdfEvidenceService } from "./trade-pdf-evidence.service";
import type { TradePdfEvidenceInput } from "./types";

const request = {} as ClientRequest;
test("canonical JSON/hash golden: recursive key sort, UTF8, scalar spelling, preserved array order", () => {
  assert.equal(canonicalJson({ z: [{ b: 2, a: "中😀" }, 1], a: -0 }), '{"a":0,"z":[{"a":"中😀","b":2},1]}');
  assert.equal(evidenceSha256(canonicalJson({})), "44136fa355b3678a1146ad16f7e8649e94fb4fc21fe77e8310c060f61caaff8a");
  assert.equal(canonicalJson({ "10": 10, "2": 2 }), '{"10":10,"2":2}');
  assert.equal(canonicalJson({ a: 1, b: { d: 4, c: 3 } }), canonicalJson({ b: { c: 3, d: 4 }, a: 1 }));
  assert.notEqual(canonicalJson([1, 2]), canonicalJson([2, 1]));
});
test("canonical rejects every silently dropped/coerced nonJSON value and cycles/accessors", () => {
  const cycle: Record<string, unknown> = {}; cycle.cycle = cycle;
  const hiddenArray: unknown[] = []; Object.defineProperty(hiddenArray, "secret", { value: "x" });
  for (const value of [undefined, NaN, Infinity, -Infinity, 1n, Symbol("x"), () => 1, new Date(), new Map(), new Uint8Array(2),
    { x: undefined }, [undefined], Array(1), cycle, { get x() { throw new Error("must not invoke"); } },
    Object.defineProperty({}, "hidden", { value: "x" }), { [Symbol("key")]: 1 }, hiddenArray]) assert.throws(() => canonicalJson(value));
  const shared = { a: 1 }; assert.equal(canonicalJson([shared, shared]), '[{"a":1},{"a":1}]');
});
test("real original B17 saved PDF text + original recognition parser yields exact page two, manual correction and golden digest", () => {
  const f = evidenceFixture(), bundle = buildTradePdfEvidence(f.input, f.selectors);
  assert.equal(bundle.source.revision, 1); assert.equal(bundle.manual.selectedVersion.revision, 2);
  assert.deepEqual(bundle.recognition.fields[0].actualPages, [2]);
  assert.equal(bundle.source.text.slice(bundle.recognition.fields[0].start, bundle.recognition.fields[0].end), bundle.recognition.fields[0].quote);
  assert.equal(bundle.recognition.fields[0].offsetUnit, "UTF-16");
  assert.equal(bundle.manual.corrections[0].suggested?.value, "USD 1250"); assert.equal(bundle.manual.corrections[0].saved?.value, "USD 1200");
  assert.equal(bundle.evidenceDigest.value, "6ae468720b9b0a8759f4bbd3b572a96763a29ddd5a0562ad17fa36449d9ff9e6");
  const { evidenceDigest, ...payload } = bundle;
  assert.equal(evidenceDigest.value, evidenceSha256(canonicalJson(payload)));
  assert.equal(serializeTradePdfEvidence(bundle).toString(), canonicalJson(bundle) + "\n");
});
test("saved manual version 3 may follow PDF/recognition source 1 and accepted review 2", () => {
  const f = evidenceFixture(3), bundle = buildTradePdfEvidence(f.input, f.selectors);
  assert.equal(bundle.recognition.appliesToSelectedRevision, false);
  assert.equal(bundle.manual.recognitionReviewedVersion.revision, 2); assert.equal(bundle.manual.selectedVersion.revision, 3);
  assert.equal(bundle.manual.corrections[0].saved?.value, "USD 1190");
});
function poison(input: TradePdfEvidenceInput, path: string[], value: unknown): TradePdfEvidenceInput {
  const clone = structuredClone(input);
  let cursor: unknown = clone;
  for (const part of path.slice(0, -1)) cursor = (cursor as Record<string, unknown>)[part];
  (cursor as Record<string, unknown>)[path.at(-1)!] = value;
  if (path[0] === "report" && path[1] === "value") (clone.report as { originalBytes: Uint8Array }).originalBytes = Buffer.from(JSON.stringify(clone.report.value, null, 2) + "\n");
  return clone;
}
test("mismatched report/PDF/manual/source/Run/Trace/prompt/quote/page bindings all fail closed", () => {
  const f = evidenceFixture();
  const cases: [string[], unknown][] = [
    [["report", "value", "id"], "foreign"], [["report", "value", "recordId"], "foreign"], [["report", "value", "enterpriseId"], "foreign"],
    [["report", "value", "snapshot", "enterprise", "synthetic"], false], [["report", "value", "snapshot", "recognition", "runId"], "foreign"],
    [["pdf", "recordId"], "foreign"], [["pdf", "enterpriseId"], "foreign"], [["pdf", "sourceRevision"], 2], [["pdf", "contentChecksum"], "0".repeat(64)],
    [["pdf", "content"], "Forged source text"], [["pdf", "file", "checksum"], "bad"], [["pdf", "parserVersion"], "other"], [["pdf", "pages", "1", "start"], 29],
    [["recognition", "bindingValid"], false], [["recognition", "runId"], null], [["recognition", "traceId"], null], [["recognition", "promptVersion"], "other"],
    [["recognition", "parseErrorCode"], "FAILED"], [["recognition", "reviewerMemberId"], "foreign"], [["recognition", "suggestion", "fields", "0", "start"], 0],
    [["recognition", "sourceDraft", "text"], "Forged source text"], [["sourceVersion", "revision"], 2], [["reviewedVersion", "actorMemberId"], "foreign"],
    [["manualVersion", "draft", "fields", "0", "value"], "changed"], [["manualVersion", "createdAt"], "2026-12-01T00:09:00.000Z"],
  ];
  for (const [path, value] of cases) assert.throws(() => buildTradePdfEvidence(poison(f.input, path, value), f.selectors), HttpException, path.join("."));
  assert.throws(() => buildTradePdfEvidence(f.input, { ...f.selectors, pdfImportId: "foreign" }), ConflictException);
});
test("unsupported report v1/v3, text source and modified original bytes reject without mutating the original", () => {
  const f = evidenceFixture(), saved = Buffer.from(f.input.report.originalBytes), original = JSON.stringify(f.input.report.value);
  for (const format of [1, 3]) {
    let v = poison(f.input, ["report", "value", "formatVersion"], format); v = poison(v, ["report", "value", "snapshot", "formatVersion"], format);
    assert.throws(() => buildTradePdfEvidence(v, f.selectors), (error: unknown) => error instanceof HttpException
      && error.getStatus() === 409 && (error.getResponse() as { code: string }).code === "PDF_EVIDENCE_UNSUPPORTED_REPORT");
  }
  assert.throws(() => buildTradePdfEvidence(poison(f.input, ["report", "value", "snapshot", "source", "sourceMode"], "text"), f.selectors),
    (error: unknown) => error instanceof HttpException && error.getStatus() === 422);
  assert.throws(() => buildTradePdfEvidence(poison(f.input, ["report", "originalBytes"], Buffer.from("changed")), f.selectors));
  buildTradePdfEvidence(f.input, f.selectors);
  assert.equal(JSON.stringify(f.input.report.value), original); assert.deepEqual(Buffer.from(f.input.report.originalBytes), saved);
  assert.equal(buildTradePdfEvidence(f.input, f.selectors).report.originalBytesSha256, evidenceSha256(saved));
});
test("original TradeReportsService export serializer produces exactly the original bytes hashed by evidence", async () => {
  const f = evidenceFixture(), report = f.input.report.value; let queries = 0;
  const scope = { projectId: "project", enterpriseId: f.selectors.enterpriseId, workspaceId: "workspace", memberId: "b17-member-1", role: "user", recordVisibility: "own-or-assigned", synthetic: true,
    tx: { $queryRaw: async () => {
      queries++;
      if (queries === 1) return [{ id: f.selectors.recordId }];
      if (queries === 2) return [{ recordId: f.selectors.recordId }];
      return [{ id: report.id, recordId: report.recordId, sourceRevision: report.sourceRevision, formatVersion: report.formatVersion,
        snapshot: structuredClone(report.snapshot), createdBy: report.createdBy, createdAt: new Date(report.createdAt), analysisId: null, analysisRevision: null }];
    } } } as unknown as BusinessScope;
  const access: BusinessAccess = { run: async (_req, _action, _selected, operation) => operation(scope) };
  const original = await new TradeReportsService(access, new ConfigService()).export(request, f.selectors.recordId, f.selectors.reportId, { enterpriseId: f.selectors.enterpriseId });
  assert.deepEqual(original.bytes, Buffer.from(f.input.report.originalBytes));
  assert.equal(evidenceSha256(original.bytes), buildTradePdfEvidence(f.input, f.selectors).report.originalBytesSha256);
});
test("source quote occurrences and UTF16 offsets are verified against saved text, with actual cross-page ranges", () => {
  const f = evidenceFixture();
  const quote = f.input.pdf.content;
  const field = { id: "all", label: "All", value: "All", quote, occurrence: 1, start: 0, end: quote.length };
  let v = poison(f.input, ["recognition", "suggestion", "fields"], [field]);
  v = poison(v, ["report", "value", "snapshot", "recognition", "suggestion", "fields"], [field]);
  assert.deepEqual(buildTradePdfEvidence(v, f.selectors).recognition.fields[0].actualPages, [1, 2]);
  v = poison(v, ["recognition", "suggestion", "fields", "0", "occurrence"], 2);
  assert.throws(() => buildTradePdfEvidence(v, f.selectors));
});
test("emoji quote boundaries use UTF16 code units and reject an otherwise matching half-surrogate quote", () => {
  const f = evidenceFixture(), text = "😀\n\nInvoice amount USD 1250";
  let v = poison(f.input, ["pdf", "content"], text);
  v = poison(v, ["pdf", "contentChecksum"], evidenceSha256(text));
  v = poison(v, ["pdf", "pages"], [{ page: 1, start: 0, end: 2 }, { page: 2, start: 4, end: text.length }]);
  for (const path of [["sourceVersion", "draft", "text"], ["reviewedVersion", "draft", "text"], ["manualVersion", "draft", "text"],
    ["recognition", "sourceDraft", "text"], ["recognition", "reviewedDraft", "text"], ["report", "value", "snapshot", "source", "draft", "text"]]) v = poison(v, path, text);
  const field = { id: "amount", label: "Amount", value: "USD 1250", quote: "😀", occurrence: 1, start: 0, end: 2 };
  v = poison(v, ["recognition", "suggestion", "fields"], [field]);
  v = poison(v, ["report", "value", "snapshot", "recognition", "suggestion", "fields"], [field]);
  assert.deepEqual(buildTradePdfEvidence(v, f.selectors).recognition.fields[0].actualPages, [1]);
  const half = { ...field, quote: "\uDE00", start: 1 };
  v = poison(v, ["recognition", "suggestion", "fields"], [half]);
  v = poison(v, ["report", "value", "snapshot", "recognition", "suggestion", "fields"], [half]);
  assert.throws(() => buildTradePdfEvidence(v, f.selectors), ConflictException);
});
test("manifest is a bounded safe projection without quotes, manual values, headers or source text", () => {
  const f = evidenceFixture(), bundle = buildTradePdfEvidence(f.input, f.selectors), manifest = serializeTradePdfEvidenceManifest(bundle);
  assert.equal(manifest.download.byteLength, serializeTradePdfEvidence(bundle).length);
  assert.equal(manifest.report.originalBytesSha256, evidenceSha256(f.input.report.originalBytes));
  assert.doesNotMatch(JSON.stringify(manifest), /USD 1250|USD 1200|runId|traceId|promptVersion|headers|sourceText|quote/);
});
test("selectors accept only stable original IDs and reject client checksums/body/results/identity", () => {
  const f = evidenceFixture(), { reportId, ...query } = f.selectors;
  assert.deepEqual(parseEvidenceSelectors(reportId, query), f.selectors);
  for (const key of ["checksum", "body", "results", "sourceRevision", "fileId", "memberId", "action"]) assert.throws(() => parseEvidenceSelectors(reportId, { ...query, [key]: "forged" }));
  for (const id of ["bad/path", "bad\r\nHeader", "good\n", "", ["good"]]) assert.throws(() => parseEvidenceSelectors(id, query));
});
function ownerFixture(failure?: "fileDenied" | "audit") {
  const fixture = evidenceFixture(), actions: string[] = [];
  const owner: TradePdfEvidenceOwner = { async run(_request, selection, operation) {
    actions.push(selection.action);
    if (failure === "fileDenied") throw new ForbiddenException();
    const value = await operation(fixture.input);
    if (failure === "audit") throw new ServiceUnavailableException({ code: "BUSINESS_AUDIT_UNAVAILABLE" });
    actions.push("committed"); return value;
  } };
  const service = new TradePdfEvidenceService(owner), controller = new TradePdfEvidenceController(service);
  return { ...fixture, actions, service, controller };
}
test("original port view/export actions and successful download emit headers only after commit", async () => {
  const f = ownerFixture(), { reportId, ...query } = f.selectors, headers: Record<string, unknown> = {}; let bytes: unknown;
  const response = { setHeader(k: string, v: unknown) { assert.equal(f.actions.at(-1), "committed"); headers[k] = v; }, end(v: unknown) { bytes = v; } } as ServerResponse;
  const manifest = await f.controller.read(request, reportId, query, response); await f.controller.download(request, reportId, query, response);
  assert.deepEqual(f.actions, ["view", "committed", "export", "committed"]);
  assert.equal(headers["Content-Type"], "application/json"); assert.equal(headers["Content-Disposition"], `attachment; filename="${manifest.download.originalName}"`);
  assert.equal((bytes as Buffer).length, manifest.download.byteLength);
});
test("port file denial or post-operation audit failure leaks neither manifest nor header nor byte", async () => {
  for (const failure of ["fileDenied", "audit"] as const) {
    const f = ownerFixture(failure), { reportId, ...query } = f.selectors; let writes = 0;
    const response = { setHeader() { writes++; }, end() { writes++; } } as unknown as ServerResponse;
    await assert.rejects(f.controller.read(request, reportId, query, response));
    await assert.rejects(f.controller.download(request, reportId, query, response));
    assert.equal(writes, 0); assert.ok(!f.actions.includes("committed"));
  }
  assert.throws(() => new TradePdfEvidenceService().read(request, "report", { enterpriseId: "enterprise", recordId: "record" }), ServiceUnavailableException);
});
test("committed producer sample is generated by actual serializer + original envelope/error filters", async () => {
  const actual = await generateEvidenceContractSamples();
  assert.deepEqual(actual, JSON.parse(readFileSync(join(__dirname, "contract-samples.json"), "utf8")));
  assert.equal((actual.envelope as { success: boolean }).success, true);
});
test("root integration: original filter must preserve explicit evidence unsupported 422 and safe machine codes", async () => {
  const actual = await generateEvidenceContractSamples();
  const source = actual.errors.source as { status: number; headers: Record<string, string> };
  const unsupported = actual.errors.unsupported as { status: number; headers: Record<string, string> };
  assert.equal(source.status, 422, "Root must add 422 to original filter; do not weaken this assertion");
  assert.equal(source.headers["X-AIJ-Error-Code"], "PDF_EVIDENCE_UNSUPPORTED_SOURCE");
  assert.equal(unsupported.status, 409); assert.equal(unsupported.headers["X-AIJ-Error-Code"], "PDF_EVIDENCE_UNSUPPORTED_REPORT");
});
