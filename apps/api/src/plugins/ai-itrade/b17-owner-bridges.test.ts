import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { ForbiddenException, ServiceUnavailableException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { ModuleRef } from "@nestjs/core";
import type { BusinessScope } from "./business-access";
import { ITradeBusinessFiles } from "./business-files";
import { ITradeAdminPublicationValidity } from "./admin-publication-validity.bridge";
import type { CampaignPublicationService } from "./campaign-publication/campaign-publication.service";

test("stricter importing owner rejects file metadata before loading storage and original callers keep their read path", async () => {
  let reads = 0;
  const tx = { $queryRaw: async () => [{ id: "file" }], fileAsset: { findFirst: async () => ({ id: "file", mimeType: "application/pdf", size: 6 * 1024 * 1024, status: "active" }) } };
  const scope = { tx, projectId: "p", enterpriseId: "e", workspaceId: "w", memberId: "m", role: "user", recordVisibility: "own-or-assigned", synthetic: true } as unknown as BusinessScope;
  const files = new ITradeBusinessFiles(new ConfigService({ projectId: "p" }), { get: () => ({ read: async () => { reads++; return Buffer.from("pdf"); } }) } as unknown as ModuleRef);
  await assert.rejects(files.readOwnForImport(scope, "file", asset => { if (asset.size > 5 * 1024 * 1024) throw new ForbiddenException(); }), ForbiddenException);
  assert.equal(reads, 0);
  assert.equal((await files.readOwnForImport(scope, "file")).bytes.toString(), "pdf"); assert.equal(reads, 1);
});

test("Admin validity uses the exact original tx and only classifies original authorization denial as invalid", async () => {
  let calls = 0;
  const scope = { tx: { $queryRaw: async () => [{ public_slug: "s".repeat(32), status: "published" }] }, projectId: "p", enterpriseId: "e", workspaceId: "w", actorSysUserId: "sys", correlationId: "cid" };
  const original = { withPublishedInTransaction: async (received: unknown, _slug: string, callback: (p: object) => unknown) => {
    calls++; assert.equal(received, scope); return callback({ publicationId: "pub", campaignId: "campaign", enterpriseId: "e", workspaceId: "w" });
  } };
  const owner = new ITradeAdminPublicationValidity(original as unknown as CampaignPublicationService);
  const trustedScope = scope as unknown as Parameters<typeof owner.current>[0];
  assert.deepEqual(await owner.current(trustedScope, { campaignId: "campaign", publicationId: "pub" }), { currentValidity: "valid", reason: "current" });
  assert.equal(calls, 1);
  original.withPublishedInTransaction = async () => { throw new ForbiddenException(); };
  assert.deepEqual(await owner.current(trustedScope, { campaignId: "campaign", publicationId: "pub" }), { currentValidity: "invalid", reason: "source-unavailable" });
  original.withPublishedInTransaction = async () => { throw new ServiceUnavailableException(); };
  await assert.rejects(owner.current(trustedScope, { campaignId: "campaign", publicationId: "pub" }), ServiceUnavailableException);
});

test("withdrawn publication is never reported currently valid and mismatched original scope is refused", async () => {
  const scope = { tx: { $queryRaw: async () => [{ public_slug: "s".repeat(32), status: "withdrawn" }] }, projectId: "p", enterpriseId: "e", workspaceId: "w", actorSysUserId: "sys", correlationId: "cid" };
  const original = { withPublishedInTransaction: async (_s: unknown, _slug: string, cb: (p: object) => unknown) => cb({ publicationId: "different", campaignId: "campaign", enterpriseId: "e", workspaceId: "w" }) };
  const owner = new ITradeAdminPublicationValidity(original as unknown as CampaignPublicationService);
  const trustedScope = scope as unknown as Parameters<typeof owner.current>[0];
  assert.deepEqual(await owner.current(trustedScope, { campaignId: "campaign", publicationId: "pub" }), { currentValidity: "invalid", reason: "withdrawn" });
  scope.tx.$queryRaw = async () => [{ public_slug: "s".repeat(32), status: "published" }];
  assert.equal((await owner.current(trustedScope, { campaignId: "campaign", publicationId: "pub" })).currentValidity, "invalid");
});
