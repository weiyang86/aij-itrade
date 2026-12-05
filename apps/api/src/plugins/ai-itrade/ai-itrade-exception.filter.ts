import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Optional, ServiceUnavailableException } from "@nestjs/common";
import { ModuleRef } from "@nestjs/core";
import type { ClientRequest } from "../../client-auth/client-auth.security";
import type { ITradeBusinessAccessService } from "./business-access/business-access.service";
import { entryAudit, failureAudited } from "./entry-audit";
import { adminEntryAudit } from "./admin-entry-audit";
import type { AdminRequest } from "../../auth/auth.types";
import type { ITradeAdminBusinessAccess } from "./admin-access";
import type { ITradePublicCampaignAccess } from "./campaign-public-access.service";
import type { ServerResponse } from "node:http";
import { PDF_REJECTION_CODES } from "./pdf-knowledge/pdf-error";

@Catch()
export class ITradeExceptionFilter implements ExceptionFilter {
  constructor(@Optional() private readonly modules?: ModuleRef) {}
  async catch(error: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp(), response = http.getResponse<ServerResponse>();
    const request = http.getRequest<ClientRequest & { path?: string }>(), descriptor = entryAudit(request);
    const adminDescriptor = adminEntryAudit(request);
    if (/^\/(?:api\/)?public\/plugins\/ai-itrade\/campaigns(?:\/|$)/.test(request.path ?? "") && !failureAudited(request) && this.modules) {
      try { await this.modules.get<ITradePublicCampaignAccess>("ITRADE_PUBLIC_CAMPAIGN_ACCESS", { strict: false }).auditEntryRejection(request); }
      catch { error = new ServiceUnavailableException("Audit unavailable"); }
    }
    if (adminDescriptor && !failureAudited(request) && this.modules) {
      try { await this.modules.get<ITradeAdminBusinessAccess>("ITRADE_ADMIN_BUSINESS_ACCESS", { strict: false }).auditEntryRejection(http.getRequest<AdminRequest>(), adminDescriptor); }
      catch { error = new ServiceUnavailableException("Audit unavailable"); }
    }
    if (descriptor && !failureAudited(request) && this.modules) {
      try { await this.modules.get<ITradeBusinessAccessService>("ITRADE_BUSINESS_ACCESS", { strict: false }).auditEntryRejection(request, descriptor); }
      catch { /* Database failure never turns an authentication/validation rejection into success. */ }
    }
    const rawStatus = error instanceof HttpException ? error.getStatus() : 503;
    const status = [400, 401, 403, 404, 409, 410, 422, 429, 503].includes(rawStatus) ? rawStatus : 503;
    const body = error instanceof HttpException ? error.getResponse() : null;
    const configurationCode = body && typeof body === "object" && "code" in body &&
      ["ADMIN_AUTH_NOT_CONFIGURED", "CLIENT_AUTH_NOT_CONFIGURED"].includes(String(body.code)) ? String(body.code) : null;
    const fileCode = status === 404 && body && typeof body === "object" && "code" in body && body.code === "FILE_UNAVAILABLE" ? "FILE_UNAVAILABLE" : null;
    const businessCodes: Readonly<Record<number, readonly string[]>> = {
      400: PDF_REJECTION_CODES,
      409: ["MARKETING_SOURCE_CHANGED", "MARKETING_REQUEST_CONFLICT", "MARKETING_RESULT_CHANGED", "PDF_EVIDENCE_UNSUPPORTED_REPORT", "PDF_EVIDENCE_BINDING_INVALID"],
      410: ["MODEL_CONTENT_EXPIRED"], 429: ["MODEL_RATE_LIMITED", "MODEL_BUDGET_EXHAUSTED", "MODEL_REQUEST_LIMIT_REACHED", "TRADE_RECOGNITION_REQUEST_LIMIT_REACHED", "TRADE_RECOGNITION_LIMIT_REACHED", "PDF_BUSY"],
      422: ["PDF_EVIDENCE_UNSUPPORTED_SOURCE"],
      503: ["MARKETING_MODEL_UNAVAILABLE", "MARKETING_PLAN_MODEL_UNAVAILABLE", "MODEL_UNAVAILABLE", "MODEL_CONTEXT_LIMIT", "TRADE_RECOGNITION_CONTEXT_LIMIT", "PDF_OWNER_UNAVAILABLE", "PDF_EVIDENCE_OWNER_UNAVAILABLE"],
    };
    const businessCode = body && typeof body === "object" && "code" in body && businessCodes[status]?.includes(String(body.code)) ? String(body.code) : null;
    const code = configurationCode ?? fileCode ?? businessCode ?? ({ 400: "SCOPE_REQUIRED", 401: "SESSION_REQUIRED", 403: "ACCESS_DENIED", 404: "PLUGIN_DISABLED", 409: "VERSION_CONFLICT", 410: "CONTENT_EXPIRED", 422: "UNSUPPORTED_SOURCE", 429: "RATE_LIMITED", 503: "HOST_UNAVAILABLE" }[status] ?? "HOST_UNAVAILABLE");
    response.statusCode = status;
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("X-AIJ-Error-Code", code);
    response.setHeader("Content-Type", "application/json; charset=utf-8");
    response.end(JSON.stringify({ success: false, data: null, message: code, error: {
      code, message: code, correlationId: http.getRequest<{ correlationId?: string }>().correlationId ?? null
    } }));
  }
}
