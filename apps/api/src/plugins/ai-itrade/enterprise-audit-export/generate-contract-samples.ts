import "reflect-metadata";
import { BadRequestException, ConflictException, ForbiddenException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import type { ArgumentsHost, CallHandler, ExecutionContext, HttpException } from "@nestjs/common";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { lastValueFrom, of } from "rxjs";
import { TransformInterceptor } from "../../../common/interceptors/transform.interceptor";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { BUSINESS_AUDIT_KINDS, type BusinessAuditKind } from "../enterprise-business-audit/contracts";
import { sampleRow } from "../enterprise-business-audit/generate-contract-samples";
import { serializeAuditRow, serializeDirectory } from "../enterprise-business-audit/serializer";
import { auditExportQuery } from "./dto";
import { serializeAuditExport } from "./serializer";

export const sampleExportQuery = auditExportQuery({ enterpriseId: "enterprise-sample", from: "2026-11-24T00:00:00Z", to: "2026-12-01T00:00:00Z" });
const successWire = (data: unknown) => lastValueFrom(new TransformInterceptor().intercept({} as ExecutionContext, { handle: () => of(data) } as CallHandler));
async function errorWire(error: HttpException) {
  let body = ""; const headers: Record<string, string> = {};
  const response = { statusCode: 0, setHeader(k: string, v: string) { headers[k] = v; }, end(v: string) { body = v; } };
  const host = { switchToHttp: () => ({ getResponse: () => response, getRequest: () => ({ correlationId: "cid-sample" }) }) } as unknown as ArgumentsHost;
  await new ITradeExceptionFilter().catch(error, host);
  return { status: response.statusCode, headers, body: JSON.parse(body) as unknown };
}
export async function generateAuditExportSamples() {
  const byKind = Object.fromEntries(await Promise.all((Object.keys(BUSINESS_AUDIT_KINDS) as BusinessAuditKind[]).map(async kind => {
    const query = { ...sampleExportQuery, page: 1, pageSize: 50 };
    const row = serializeAuditRow(sampleRow(kind), kind, query);
    const failed = serializeAuditRow({ ...sampleRow(kind), id: "audit-failed-" + kind, status: "failed", actorId: null, correlationId: null }, kind, query);
    const value = serializeAuditExport([row, failed], kind, sampleExportQuery), empty = serializeAuditExport([], kind, sampleExportQuery);
    const directory = { ...serializeDirectory({ projectId: "project-sample", enterprises: [{ id: sampleExportQuery.enterpriseId, name: "Synthetic enterprise", synthetic: true }] }), kind };
    return [kind, { value, empty, directory, envelope: await successWire(value), emptyEnvelope: await successWire(empty), directoryEnvelope: await successWire(directory) }];
  })));
  return { provenance: "Synthetic owner rows through production original projection/export serializer/global envelope/exception filter; no DB or live HTTP evidence",
    base: "/api/admin/plugins/ai-itrade/business-audit", query: sampleExportQuery, byKind,
    errors: { invalid: await errorWire(new BadRequestException()), session: await errorWire(new UnauthorizedException()),
      denied: await errorWire(new ForbiddenException()), overflow: await errorWire(new ConflictException("Audit export exceeds 500 rows")),
      unavailable: await errorWire(new ServiceUnavailableException()) } };
}
if (require.main === module) generateAuditExportSamples().then(samples => {
  writeFileSync(join(__dirname, "contract-samples.json"), JSON.stringify(samples, null, 2) + "\n");
}).catch(error => { console.error(error instanceof Error ? error.message : "Sample generation failed"); process.exitCode = 1; });
