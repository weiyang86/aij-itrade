import "reflect-metadata";
import { ConflictException, ForbiddenException, HttpException, NotFoundException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import type { ArgumentsHost, CallHandler, ExecutionContext } from "@nestjs/common";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import PDFDocument from "pdfkit";
import { lastValueFrom, of } from "rxjs";
import { TransformInterceptor } from "../../../common/interceptors/transform.interceptor";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { PdfKnowledgeParser } from "../pdf-knowledge/pdf-parser";
import { PdfRejection } from "../pdf-knowledge/pdf-error";
import { serializeTradePdfDetail, serializeTradePdfSummary, tradePdfHash, tradePdfLimits } from "./serializer";
import { TradePdfCreateDto, TradePdfPreviewDto, tradePdfInput } from "./trade-pdf-import.dto";
import type { TradePdfStoredSource } from "./types";

async function errorWire(error: HttpException) {
  let json = ""; const headers: Record<string, string> = {};
  // Only response transport is a double. Original production filter builds the actual error envelope.
  const response = { statusCode: 0, setHeader(k: string, v: string) { headers[k] = v; }, end(v: string) { json = v; } };
  const host = { switchToHttp: () => ({ getResponse: () => response, getRequest: () => ({ correlationId: "b17-contract-sample" }) }) } as unknown as ArgumentsHost;
  await new ITradeExceptionFilter().catch(error, host);
  return { status: response.statusCode, headers, body: JSON.parse(json) as unknown };
}
const successWire = (data: unknown) => lastValueFrom(new TransformInterceptor().intercept({} as ExecutionContext, { handle: () => of(data) } as CallHandler));
export async function generateTradePdfContractSamples() {
  const doc = new PDFDocument({ compress: true, info: { CreationDate: new Date("2026-12-01T00:00:00.000Z"), ModDate: new Date("2026-12-01T00:00:00.000Z") } }), chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (c: Buffer) => chunks.push(c)); doc.on("end", () => resolve(Buffer.concat(chunks))); doc.on("error", reject);
  });
  doc.text("Synthetic trade contract B17"); doc.addPage().text("Invoice amount USD 1250"); doc.end();
  const bytes = await done, extraction = await new PdfKnowledgeParser().extract(bytes, tradePdfLimits());
  const file = { id: "b17-fixture-file", originalName: "synthetic-trade.pdf", mimeType: "application/pdf", size: bytes.length, checksum: tradePdfHash(bytes) };
  const stored: TradePdfStoredSource = { ...extraction, file, id: "b17-import-1", recordId: "b17-trade-record-1", enterpriseId: "b17-enterprise-1",
    sourceRevision: 1, documentType: "contract", createdAt: "2026-12-01T00:00:00.000Z", synthetic: true, idempotentReplay: false, contentChecksum: tradePdfHash(extraction.content) };
  const summary = serializeTradePdfSummary(stored), detail = serializeTradePdfDetail(stored);
  const preview = { ...extraction, file, documentType: stored.documentType }, list = { items: [summary], total: 1, page: 1, pageSize: 20 }, empty = { items: [], total: 0, page: 1, pageSize: 20 };
  const previewRequest = tradePdfInput(TradePdfPreviewDto, { enterpriseId: stored.enterpriseId, fileAssetId: file.id, documentType: "contract" });
  return {
    provenance: "REAL shared PdfKnowledgeParser + synthetic PDFKit bytes + production trade serializer/global interceptor/exception filter; owner/DB/HTTP not integrated",
    requests: { preview: previewRequest, create: tradePdfInput(TradePdfCreateDto, { ...previewRequest, expectedChecksum: file.checksum, idempotencyKey: "b17-retry-1" }) },
    preview, list, empty, summary, detail,
    envelopes: { preview: await successWire(preview), list: await successWire(list), empty: await successWire(empty), summary: await successWire(summary), detail: await successWire(detail) },
    errors: {
      session: await errorWire(new UnauthorizedException()), denied: await errorWire(new ForbiddenException()),
      file: await errorWire(new NotFoundException({ code: "FILE_UNAVAILABLE" })), conflict: await errorWire(new ConflictException()),
      unavailable: await errorWire(new ServiceUnavailableException({ code: "PDF_OWNER_UNAVAILABLE" })),
      textBytes: await errorWire(new PdfRejection("PDF_CONTENT_BYTES_LIMIT")), busy: await errorWire(new HttpException({ code: "PDF_BUSY" }, 429)),
    },
  };
}
if (require.main === module) generateTradePdfContractSamples().then(samples => {
  writeFileSync(join(__dirname, "contract-samples.json"), JSON.stringify(samples, null, 2) + "\n");
}).catch(() => { process.exitCode = 1; });
