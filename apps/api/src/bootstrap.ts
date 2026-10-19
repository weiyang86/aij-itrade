import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { ValidationPipe } from "@nestjs/common";
import { loadRuntimeEnvironment } from "../../../scripts/runtime-environment.cjs";
import { AppModule } from "./app.module";
import { TransformInterceptor } from "./common/interceptors/transform.interceptor";
import { correlateRequest } from "./common/interceptors/correlation.interceptor";
import type { IncomingMessage, ServerResponse } from "node:http";

export async function createApplication() {
  const runtime = loadRuntimeEnvironment();
  const app = await NestFactory.create(AppModule.forRoot(), { rawBody: true });
  if (runtime.trustProxyHops > 0) app.getHttpAdapter().getInstance().set("trust proxy", runtime.trustProxyHops);
  app.setGlobalPrefix("api");
  app.enableCors({ origin: runtime.webUrl, credentials: true });
  app.use((request: IncomingMessage & { correlationId?: string }, response: ServerResponse, next: () => void) => { correlateRequest(request, response); next(); });
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  app.useGlobalInterceptors(new TransformInterceptor());
  app.enableShutdownHooks();
  return app;
}
