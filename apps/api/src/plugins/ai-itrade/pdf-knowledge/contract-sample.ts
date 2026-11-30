/** Controller/DTO serialization samples for D/client adapters.
 * Only the original owner port is simulated: NO DB/HTTP/session acceptance evidence.
 * PDF extraction uses the real pinned library and generated original PDFKit bytes.
 */
import "reflect-metadata";
import { ConfigService } from "@nestjs/config";
import { HttpException } from "@nestjs/common";
import { createHash } from "node:crypto";
import PDFDocument from "pdfkit";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { PdfKnowledgeOwner, PdfPrepared } from "./owner.port";
import type { PdfImport, PdfSource } from "./types";
import { PdfKnowledgeController } from "./pdf-knowledge.controller";
import { PdfKnowledgeService } from "./pdf-knowledge.service";
import { PdfKnowledgeParser } from "./pdf-parser";

export async function pdfKnowledgeContractSamples() {
  const pdf = new PDFDocument(), chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    pdf.on("data", (b: Buffer) => chunks.push(b)); pdf.on("end", () => resolve(Buffer.concat(chunks))); pdf.on("error", reject);
  });
  pdf.text("Synthetic contract. Warranty: ten years."); pdf.addPage().text("Synthetic invoice. Total USD 120."); pdf.end();
  const bytes = await done;
  const input = { enterpriseId: "enterprise-synthetic", fileAssetId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    documentCode: "synthetic-pdf-contract", title: "合成文字PDF", idempotencyKey: "sample-key-1" };
  const file = { id: input.fileAssetId, originalName: "synthetic-contract.pdf", mimeType: "application/pdf", size: bytes.length,
    checksum: createHash("sha256").update(bytes).digest("hex") };
  const request = { client: { id: "member-synthetic" }, clientClaims: { sub: "member-synthetic", sessionId: "session-synthetic", tokenVersion: 1 },
    headers: { origin: "http://localhost:3655", "sec-fetch-site": "same-origin" } } as unknown as ClientRequest;
  let item: PdfImport, source: PdfSource, mode: "single" | "empty" | "pagination" = "single";
  const owner: PdfKnowledgeOwner = {
    async prepare(_context, body): Promise<PdfPrepared> { return { kind: "prepared", input: body, file, bytes,
      projectId: "project-synthetic", enterpriseId: input.enterpriseId, workspaceId: "workspace-synthetic", memberId: "member-synthetic" }; },
    async commit(_context, prepared, extraction) {
      item = { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", projectId: prepared.projectId, enterpriseId: prepared.enterpriseId,
        workspaceId: prepared.workspaceId, memberId: prepared.memberId, file, documentId: "csyntheticdocument000000001", documentCode: input.documentCode,
        title: input.title, sourceRevision: 1, parserVersion: extraction.parserVersion, pageCount: extraction.pageCount, pages: extraction.pages,
        actorMemberId: prepared.memberId, createdAt: "2026-11-30T08:00:00.000Z", idempotentReplay: false };
      source = { ...item, content: extraction.content }; return item;
    },
    async list(_context, q) { return { items: mode === "empty" ? [] : [item], total: mode === "empty" ? 0 : mode === "pagination" ? 21 : 1, ...q }; },
    async read() { return item; }, async source() { return source; },
  };
  const controller = new PdfKnowledgeController(new PdfKnowledgeService(new PdfKnowledgeParser(), owner), new ConfigService({ webUrl: "http://localhost:3655" }));
  const created = await controller.create(request, input);
  const nonEmpty = await controller.list(request, { enterpriseId: input.enterpriseId });
  mode = "empty"; const empty = await controller.list(request, { enterpriseId: input.enterpriseId });
  mode = "pagination"; const paginated = await controller.list(request, { enterpriseId: input.enterpriseId, page: "2", pageSize: "20" });
  const detail = await controller.read(request, created.id, { enterpriseId: input.enterpriseId });
  const originalSource = await controller.source(request, created.id, { enterpriseId: input.enterpriseId });
  let error: unknown;
  try { await controller.create(request, { ...input, content: "client-forged body" }); }
  catch (e) { if (!(e instanceof HttpException)) throw e; error = { status: e.getStatus(), response: e.getResponse() }; }
  // Serialize the actual controller return values exactly as JSON transport does.
  return JSON.parse(JSON.stringify({ created, nonEmpty, empty, paginated, detail, source: originalSource, error })) as {
    created: PdfImport; nonEmpty: { items: PdfImport[]; total: number; page: number; pageSize: number };
    empty: { items: PdfImport[]; total: number; page: number; pageSize: number };
    paginated: { items: PdfImport[]; total: number; page: number; pageSize: number };
    detail: PdfImport; source: PdfSource; error: { status: number; response: unknown };
  };
}
