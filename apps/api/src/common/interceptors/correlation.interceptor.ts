import { randomUUID } from "node:crypto";
import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from "@nestjs/common";
import type { Observable } from "rxjs";

const CORRELATION_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{7,127}$/;

export function resolveCorrelationId(value: unknown) {
  const candidate = Array.isArray(value) ? value[0] : value;
  return typeof candidate === "string" && CORRELATION_PATTERN.test(candidate) ? candidate : randomUUID();
}

export function correlateRequest(request: { headers: Record<string, string | string[] | undefined>; correlationId?: string }, response: { setHeader(name: string, value: string): void }) {
  request.correlationId = resolveCorrelationId(request.correlationId ?? request.headers["x-correlation-id"]);
  response.setHeader("x-correlation-id", request.correlationId);
}

@Injectable()
export class CorrelationInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const request = context.switchToHttp().getRequest<{ headers: Record<string, string | string[] | undefined>; correlationId?: string }>();
    const response = context.switchToHttp().getResponse<{ setHeader(name: string, value: string): void }>();
    correlateRequest(request, response);
    return next.handle();
  }
}
