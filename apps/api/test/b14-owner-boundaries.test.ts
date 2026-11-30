import "reflect-metadata";
import assert from "node:assert/strict";
import { test } from "node:test";
import { ConfigService } from "@nestjs/config";
import type { ModuleRef } from "@nestjs/core";
import type { Prisma } from "@prisma/client";
import { HttpException } from "@nestjs/common";
import { ITradeBusinessFiles } from "../src/plugins/ai-itrade/business-files";
import type { BusinessScope } from "../src/plugins/ai-itrade/business-access";

test("document assignment never borrows the uploader's personal FileAsset scope", async () => {
  let reads = 0;
  const tx = { $queryRaw: async (sql: TemplateStringsArray) => sql.join("").includes("scoped_record") ? [{ owner_member_id: "uploader" }] : [{ id: "file" }],
    fileAsset: { findFirst: async ({ where }: { where: { projectId: string; ownerId: string } }) =>
      where.projectId === "project" && where.ownerId === "uploader" ? { id: "file", mimeType: "text/plain", originalName: "synthetic.txt" } : null } };
  const modules = { get: () => ({ read: async () => { reads++; return Buffer.from("synthetic"); } }) } as unknown as ModuleRef;
  const files = new ITradeBusinessFiles(new ConfigService({ projectId: "project" }), modules);
  const scope = { tx: tx as unknown as Prisma.TransactionClient, projectId: "business-project", enterpriseId: "enterprise", workspaceId: "workspace",
    memberId: "assignee", role: "user", recordVisibility: "own-or-assigned", synthetic: true } satisfies BusinessScope;
  await assert.rejects(files.download(scope, "document", "file"), (e: unknown) => e instanceof HttpException && e.getStatus() === 403);
  assert.equal(reads, 0, "unauthorized personal bytes are never read");
  assert.equal((await files.download({ ...scope, memberId: "uploader" }, "document", "file")).bytes.toString(), "synthetic");
  assert.equal(reads, 1);
  const wrongProject = new ITradeBusinessFiles(new ConfigService({ projectId: "another-project" }), modules);
  await assert.rejects(wrongProject.download({ ...scope, memberId: "uploader" }, "document", "file"), (e: unknown) => e instanceof HttpException && e.getStatus() === 403);
  assert.equal(reads, 1);
});
