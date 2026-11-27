import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { randomBytes, randomUUID } from "node:crypto";
import { Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import type { AddressInfo } from "node:net";
import type { IncomingMessage, ServerResponse } from "node:http";
import { resolve } from "node:path";
import { AppModule } from "../src/app.module";
import { resolveRuntimeEnvironment } from "../../../scripts/runtime-environment.cjs";
import { TransformInterceptor } from "../src/common/interceptors/transform.interceptor";
import { correlateRequest } from "../src/common/interceptors/correlation.interceptor";
import { AuthModule } from "../src/auth/auth.module";
import { RbacModule } from "../src/rbac/rbac.module";
import { MenusModule } from "../src/menus/menus.module";
import { ClientWorkspacesModule } from "../src/client-workspaces/client-workspaces.module";
import { PrismaModule } from "../src/prisma/prisma.module";
import { ITradeRuntimeModule } from "../src/plugins/ai-itrade/ai-itrade-runtime.module";
import { CLIENT_JWT_SERVICE } from "../src/client-auth/client-auth.security";

const runtime = resolveRuntimeEnvironment({ NODE_ENV: "test", APP_ENV: "test", RUNTIME_PROFILE: "project", AIJ_PROJECT_ROOT: resolve(__dirname, "../../.."), PROJECT_ID: "ai-itrade",
  WEB_PORT: "4855", API_PORT: "4856", WEB_URL: "http://127.0.0.1:4855", NEXT_PUBLIC_API_URL: "http://127.0.0.1:4856/api",
  JWT_ISSUER: "urn:aij:ai-itrade:test:api", COOKIE_PREFIX: "ai_itrade_test", LOCAL_STORAGE_ROOT: ".artifacts/ai-itrade/test/storage", ENABLED_PLUGINS: "ai-itrade" });
async function start(module: Parameters<typeof NestFactory.create>[0]) {
  const app = await NestFactory.create(module, { logger: false, abortOnError: false });
  app.setGlobalPrefix("api");
  app.use((request: IncomingMessage, response: ServerResponse, next: () => void) => { correlateRequest(request, response); next(); });
  app.useGlobalInterceptors(new TransformInterceptor());
  await app.listen(0, "127.0.0.1");
  return { app, url: "http://127.0.0.1:" + (app.getHttpServer().address() as AddressInfo).port + "/api" };
}

test("real host boots without DB, publishes honest health and closes protected routes", async () => {
  const { app, url } = await start(AppModule.forRoot(runtime));
  try {
    const health = await fetch(url + "/plugins/ai-itrade/health");
    assert.equal(health.status, 200);
    assert.deepEqual((await health.json()).data, { code: "ai-itrade", configured: false, startupLoaded: true, ready: false, lifecycle: "not-checked", missing: ["auth", "clientAuth", "database"] });
    const live = await fetch(url + "/health");
    assert.deepEqual((await live.json()).data.enabledPlugins, ["ai-itrade"]);
    const ready = await fetch(url + "/ready");
    assert.equal(ready.status, 503);
    assert.equal((await ready.json()).data.reason, "DATABASE_NOT_CONFIGURED");
    for (const [path, code] of [["/plugins/ai-itrade/admin/context", "ADMIN_AUTH_NOT_CONFIGURED"], ["/client/plugins/ai-itrade/context", "CLIENT_AUTH_NOT_CONFIGURED"]]) {
      const response = await fetch(url + path, { headers: { "x-correlation-id": "itrade-config-check" } });
      assert.equal(response.status, 503);
      assert.equal(response.headers.get("cache-control"), "private, no-store");
      const body = await response.json();
      assert.equal(body.success, false); assert.equal(body.data, null); assert.equal(body.error.code, code);
      assert.ok(body.error.correlationId);
      assert.equal(body.error.correlationId, "itrade-config-check");
      assert.equal(response.headers.get("x-correlation-id"), body.error.correlationId);
    }
  } finally { await app.close(); }
});

test("launch exclusion removes actual plugin endpoints", async () => {
  const { app, url } = await start(AppModule.forRoot({ ...runtime, enabledPlugins: [] }));
  try {
    for (const path of ["/plugins/ai-itrade/health", "/plugins/ai-itrade/admin/context", "/client/plugins/ai-itrade/context"]) {
      const response = await fetch(url + path); assert.equal(response.status, 404);
    }
  } finally { await app.close(); }
});

@Module({}) class IdentityBoundaryTestModule {}
test("real AIJ guards reject absent, bad and cross-product sessions before any DB operation", async () => {
  // In-memory secrets are generated only for this isolated guard harness, never credentials copied from another project.
  // Database remains disabled; this harness is not a valid provisioned production runtime or a successful session test.
  const keys = ["JWT_SECRET", "CLIENT_JWT_SECRET", "CLIENT_AUTH_RATE_LIMIT_SECRET", "CLIENT_AUTH_TOKEN_SECRET"];
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  keys.forEach(key => { process.env[key] = randomBytes(32).toString("hex"); });
  const { app, url } = await start({ module: IdentityBoundaryTestModule,
    imports: [ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true, load: [() => ({ ...runtime, capabilities: { ...runtime.capabilities, auth: true, clientAuth: true } })] }), PrismaModule, AuthModule, RbacModule, MenusModule, ClientWorkspacesModule, ITradeRuntimeModule] });
  try {
    const admin = app.get(JwtService), client = app.get<JwtService>(CLIENT_JWT_SERVICE);
    const adminClaims = { sub: "absent-db-user", sessionId: randomUUID(), tokenVersion: 0, transport: "bearer", tokenKind: "admin", projectId: runtime.projectId, environment: "test" };
    const clientClaims = { sub: "absent-db-client", sessionId: randomUUID(), tokenVersion: 0, tokenKind: "client", projectId: runtime.projectId, environment: "test" };
    const cases = [
      { path: "/plugins/ai-itrade/admin/context", headers: {}, status: 401 },
      { path: "/plugins/ai-itrade/admin/context", headers: { authorization: "Bearer bad" }, status: 401 },
      { path: "/plugins/ai-itrade/admin/context", headers: { authorization: "Bearer " + await admin.signAsync(adminClaims, { expiresIn: -1 }) }, status: 401 },
      { path: "/plugins/ai-itrade/admin/context", headers: { authorization: "Bearer " + await admin.signAsync({ ...adminClaims, projectId: "another-product" }) }, status: 401 },
      { path: "/plugins/ai-itrade/admin/context", headers: { authorization: "Bearer " + await client.signAsync(clientClaims) }, status: 401 },
      { path: "/client/plugins/ai-itrade/context", headers: {}, status: 401 },
      { path: "/client/plugins/ai-itrade/context", headers: { cookie: runtime.clientSessionCookie + "=bad" }, status: 401 },
      { path: "/client/plugins/ai-itrade/context", headers: { cookie: runtime.clientSessionCookie + "=" + await client.signAsync(clientClaims, { expiresIn: -1 }) }, status: 401 },
      { path: "/client/plugins/ai-itrade/context", headers: { cookie: runtime.clientSessionCookie + "=" + await client.signAsync({ ...clientClaims, projectId: "another-product" }) }, status: 401 },
      { path: "/client/plugins/ai-itrade/context", headers: { cookie: runtime.clientSessionCookie + "=" + await admin.signAsync(adminClaims) }, status: 401 },
      { path: "/plugins/ai-itrade/admin/context", headers: { authorization: "Bearer " + await admin.signAsync(adminClaims) }, status: 503 },
      { path: "/client/plugins/ai-itrade/context", headers: { cookie: runtime.clientSessionCookie + "=" + await client.signAsync(clientClaims), "x-aij-workspace-id": "untrusted-scope" }, status: 503 }
    ];
    for (const entry of cases) {
      const response = await fetch(url + entry.path, { headers: entry.headers as Record<string, string> });
      assert.equal(response.status, entry.status, entry.path);
      const body = await response.json(); assert.equal(body.success, false); assert.equal(body.data, null);
      assert.ok(body.error.correlationId); assert.equal(response.headers.get("x-correlation-id"), body.error.correlationId);
      assert.equal(response.headers.get("cache-control"), "private, no-store");
    }
  } finally {
    await app.close();
    for (const key of keys) { if (previous[key] === undefined) delete process.env[key]; else process.env[key] = previous[key]; }
  }
});
