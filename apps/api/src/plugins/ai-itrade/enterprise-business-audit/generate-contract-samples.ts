import "reflect-metadata";
import { BadRequestException, ForbiddenException, NotFoundException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import type { ArgumentsHost, CallHandler, ExecutionContext, HttpException } from "@nestjs/common";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { lastValueFrom, of } from "rxjs";
import { TransformInterceptor } from "../../../common/interceptors/transform.interceptor";
import { ITradeExceptionFilter } from "../ai-itrade-exception.filter";
import { BUSINESS_AUDIT_KINDS, type AuditOwnerRow, type BusinessAuditKind } from "./contracts";
import { auditQuery } from "./dto";
import { serializeAuditPage, serializeAuditRow, serializeDirectory } from "./serializer";

export const sampleQuery = auditQuery({ enterpriseId: "enterprise-sample", from: "2026-11-24T00:00:00Z", to: "2026-12-01T00:00:00Z" });
export function sampleRow(kind: BusinessAuditKind): AuditOwnerRow {
  const campaign = kind === "marketing-campaign", lead = kind === "marketing-task-lead";
  return { id: "audit-" + kind, createdAt: "2026-11-30T08:30:00.000Z", module: "ai-itrade-business",
    action: campaign ? "marketing-task.campaign-update" : lead ? "marketing-task.lead-follow-up" : kind + ".update",
    status: "success", actorId: "original-actor-sample", resourceType: campaign ? "marketing-task" : kind,
    resourceId: campaign ? "task-sample" : kind + "-sample", correlationId: "cid-sample",
    sourceKind: kind, sourceRecordId: kind + "-sample", sourceEnterpriseId: sampleQuery.enterpriseId };
}
const successWire = (data: unknown) => lastValueFrom(new TransformInterceptor().intercept({} as ExecutionContext, { handle: () => of(data) } as CallHandler));
async function errorWire(error: HttpException) {
  let body = ""; const headers: Record<string, string> = {};
  const response = { statusCode: 0, setHeader(k: string, v: string) { headers[k] = v; }, end(v: string) { body = v; } };
  const host = { switchToHttp: () => ({ getResponse: () => response, getRequest: () => ({ correlationId: "cid-sample" }) }) } as unknown as ArgumentsHost;
  await new ITradeExceptionFilter().catch(error, host);
  return { status: response.statusCode, headers, body: JSON.parse(body) as unknown };
}
export async function generateBusinessAuditSamples() {
  const kinds = Object.keys(BUSINESS_AUDIT_KINDS) as BusinessAuditKind[];
  const directory = serializeDirectory({ projectId: "project-sample", enterprises: [{ id: sampleQuery.enterpriseId, name: "Synthetic enterprise <sample>", synthetic: true }] });
  const byKind = Object.fromEntries(await Promise.all(kinds.map(async kind => {
    const row = sampleRow(kind), list = serializeAuditPage({ items: [row], total: 1 }, kind, sampleQuery);
    const empty = serializeAuditPage({ items: [], total: 0 }, kind, sampleQuery);
    const paged = serializeAuditPage({ items: [], total: 1 }, kind, { ...sampleQuery, page: 2 });
    const detail = serializeAuditRow(row, kind, sampleQuery);
    const failedDetail = serializeAuditRow({ ...row, status: "failed", actorId: null, correlationId: null }, kind, sampleQuery);
    return [kind, { list, empty, paged, detail, failedDetail, envelopes: {
      list: await successWire(list), empty: await successWire(empty), paged: await successWire(paged), detail: await successWire(detail), failedDetail: await successWire(failedDetail),
    } }];
  })));
  return { provenance: "Synthetic original-owner projection inputs through production DTO/serializer/global interceptor/exception filter; no DB or HTTP evidence",
    base: "/api/admin/plugins/ai-itrade/business-audit", requests: { list: sampleQuery, detail: sampleQuery }, directory,
    envelopes: { directory: await successWire(directory) }, byKind,
    errors: { invalid: await errorWire(new BadRequestException()), session: await errorWire(new UnauthorizedException()),
      denied: await errorWire(new ForbiddenException()), missing: await errorWire(new NotFoundException()), unavailable: await errorWire(new ServiceUnavailableException()) } };
}
if (require.main === module) generateBusinessAuditSamples().then(samples => {
  writeFileSync(join(__dirname, "contract-samples.json"), JSON.stringify(samples, null, 2) + "\n");
}).catch(error => { console.error(error instanceof Error ? error.message : "Sample generation failed"); process.exitCode = 1; });
