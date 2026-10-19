import { ArgumentsHost, Catch, HttpException, Injectable } from "@nestjs/common";
import { BaseExceptionFilter, HttpAdapterHost } from "@nestjs/core";

// Only auth responses are normalized here; other endpoint contracts keep their existing filter.
@Catch()
@Injectable()
export class AuthExceptionFilter extends BaseExceptionFilter {
  constructor(private readonly adapters: HttpAdapterHost) { super(adapters.httpAdapter); }

  catch(exception: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp();
    if (!/^\/api\/auth(?:\/|$)/.test(http.getRequest<{ url: string }>().url)) return super.catch(exception, host);
    const code = exception instanceof HttpException ? exception.getStatus() : 503;
    const status = [400, 401, 403, 404, 405, 413, 415, 429].includes(code) ? code : 503;
    const message = status === 401 ? "Invalid credentials or authorization" : status === 503 ? "Authentication service unavailable" : "Invalid authentication request";
    this.adapters.httpAdapter.reply(http.getResponse(), { success: false, data: null, message }, status);
  }
}
