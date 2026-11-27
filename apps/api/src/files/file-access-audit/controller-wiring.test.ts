import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { ServerResponse } from "node:http";
import type { AdminRequest } from "../../auth/auth.types";
import type { ClientRequest } from "../../client-auth/client-auth.security";
import type { AdminFilesService } from "../admin-files.service";
import type { ClientFilesService } from "../client-files.service";
import { AdminFilesController } from "../admin-files.controller";
import { ClientFilesController } from "../client-files.controller";
import { FileAccessAuditService } from "./file-access-audit.service";

const id = "33333333-3333-4333-8333-333333333333";
const config = new ConfigService({ projectId: "ai-itrade", webUrl: "http://127.0.0.1:4775" });
const request = { user: { id }, correlationId: id } as AdminRequest;
const asset = { bytes: Buffer.from("pure synthetic file"), mimeType: "text/plain", originalName: "synthetic.txt" };
function response(order: string[]) {
  return { statusCode: 0, setHeader: () => { order.push("header"); }, end: () => { order.push("end"); } } as unknown as ServerResponse;
}
test("real Admin download controller waits for audit before any response headers or bytes", async () => {
  const order: string[] = [];
  const files = { download: async () => { order.push("operation"); return asset; } } as unknown as AdminFilesService;
  const audit = new FileAccessAuditService({ auditLog: { create: async () => { order.push("audit"); } } });
  await new AdminFilesController(files, config, audit).download(id, request, response(order));
  assert.deepEqual(order.slice(0, 2), ["operation", "audit"]); assert.ok(order.indexOf("end") > order.indexOf("audit"));
});
test("audit failure after an owner read returns503 and sends no download headers/bytes", async () => {
  const order: string[] = [];
  const files = { download: async () => { order.push("operation"); return asset; } } as unknown as AdminFilesService;
  const audit = new FileAccessAuditService({ auditLog: { create: async () => { throw new Error("PRIVATE_DB_CANARY"); } } });
  await assert.rejects(new AdminFilesController(files, config, audit).download(id, request, response(order)), error => error instanceof ServiceUnavailableException && !error.message.includes("CANARY"));
  assert.deepEqual(order, ["operation"]);
});
test("real client download controller records owner refusal and preserves404 before bytes", async () => {
  const order: string[] = [];
  const files = { download: async () => { throw new NotFoundException("private owner value"); } } as unknown as ClientFilesService;
  const audit = new FileAccessAuditService({ auditLog: { create: async ({ data }) => { assert.equal(data.status, "failed"); assert.equal(data.userId, null); order.push("audit"); } } });
  const req = { client: { id, email: null, nickname: "synthetic" }, correlationId: id } as ClientRequest;
  await assert.rejects(new ClientFilesController(files, config, audit).download(id, req, response(order)), NotFoundException);
  assert.deepEqual(order, ["audit"]);
});
