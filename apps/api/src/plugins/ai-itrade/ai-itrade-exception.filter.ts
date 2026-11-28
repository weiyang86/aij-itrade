import { ArgumentsHost, Catch, ExceptionFilter, HttpException } from "@nestjs/common";
import type { ServerResponse } from "node:http";

@Catch()
export class ITradeExceptionFilter implements ExceptionFilter {
  catch(error: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp(), response = http.getResponse<ServerResponse>();
    const rawStatus = error instanceof HttpException ? error.getStatus() : 503;
    const status = [400, 401, 403, 404, 409, 503].includes(rawStatus) ? rawStatus : 503;
    const body = error instanceof HttpException ? error.getResponse() : null;
    const configurationCode = body && typeof body === "object" && "code" in body &&
      ["ADMIN_AUTH_NOT_CONFIGURED", "CLIENT_AUTH_NOT_CONFIGURED"].includes(String(body.code)) ? String(body.code) : null;
    const fileCode = status === 404 && body && typeof body === "object" && "code" in body && body.code === "FILE_UNAVAILABLE" ? "FILE_UNAVAILABLE" : null;
    const code = configurationCode ?? fileCode ?? ({ 400: "SCOPE_REQUIRED", 401: "SESSION_REQUIRED", 403: "ACCESS_DENIED", 404: "PLUGIN_DISABLED", 409: "VERSION_CONFLICT", 503: "HOST_UNAVAILABLE" }[status] ?? "HOST_UNAVAILABLE");
    response.statusCode = status;
    response.setHeader("Cache-Control", "private, no-store");
    response.setHeader("Content-Type", "application/json; charset=utf-8");
    response.end(JSON.stringify({ success: false, data: null, message: code, error: {
      code, message: code, correlationId: http.getRequest<{ correlationId?: string }>().correlationId ?? null
    } }));
  }
}
