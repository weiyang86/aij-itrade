import "reflect-metadata";
import { ForbiddenException } from "@nestjs/common";
import type { EnterpriseKnowledgeAccess, KnowledgeOwnerContext } from "../enterprise-knowledge/owner.port";
import type { IndustryCatalogRepository } from "../industry-catalog/ports";
import { fixture, importInput } from "../industry-catalog/test-fixture";
import { CatalogCorrectionsService } from "./catalog-corrections.service";
import type { CatalogCorrectionsRepository, CorrectionRecord } from "./ports";

export const correctionInput = () => ({ enterpriseId: "enterprise-A", idempotencyKey: "correction-1", expectedAttempt: 0,
  documentCode: "corrected-01", title: "修正合成资料", content: "修正正文：售后响应为两个工作日。" });
/** Transactional doubles only; root owns real SQL/Gate/HTTP validation. */
export async function correctionFixture() {
  const original = fixture();
  const batch = await original.service.import(original.request, { ...importInput(), idempotencyKey: "original-invalid-key", documentCode: "invalid code" });
  const rowId = batch.rows[0].id;
  let attempts: CorrectionRecord[] = [], denied = false, manageDenied = false, metadataFailure = false;
  const events: { action: string; event: string }[] = [], order: string[] = [];
  const access: EnterpriseKnowledgeAccess = { async run(request, action, selection, operation) {
    events.push({ action, event: selection.event });
    if (denied || selection.enterpriseId !== "enterprise-A") throw new ForbiddenException();
    const oldAttempts = structuredClone(attempts), docs = structuredClone(original.documents());
    try {
      return await operation({ projectId: "project-A", enterpriseId: selection.enterpriseId, workspaceId: "workspace-A",
        memberId: request.clientClaims!.sub, tx: {} as KnowledgeOwnerContext["tx"] });
    } catch (error) {
      attempts = oldAttempts; original.documents().clear(); for (const [id, doc] of docs) original.documents().set(id, doc);
      throw error;
    }
  } };
  const catalog: IndustryCatalogRepository = { ...original.repository,
    async lock() { order.push("lock"); },
    async row(c, id) { order.push("row"); return c.memberId === "member-A" && c.workspaceId === "workspace-A" && c.enterpriseId === "enterprise-A" ? original.repository.row(c, id) : null; },
  };
  const repository: CatalogCorrectionsRepository = {
    async list() { order.push("attempts"); return structuredClone(attempts); },
    async save(_c, _rowId, attempt) { attempts.push(attempt); if (metadataFailure) throw new Error("Attempt audit failed"); },
  };
  const owner = { ...original.owner, async list(c: KnowledgeOwnerContext, q: Parameters<typeof original.owner.list>[1]) {
    if (manageDenied) throw new ForbiddenException(); return original.owner.list(c, q);
  } };
  const service = new CatalogCorrectionsService(access, owner, catalog, repository);
  return { service, original, owner, batch, rowId, request: original.request, events, order, attempts: () => attempts,
    deny() { denied = true; }, denyManage() { manageDenied = true; }, failMetadata() { metadataFailure = true; } };
}

/** Real DTO -> service -> production serializer output, JSON-roundtripped for client tests. */
export async function correctionProducerSample() {
  const f = await correctionFixture(), raw = { enterpriseId: "enterprise-A" };
  const before = await f.service.detail(f.request, f.rowId, raw);
  const result = await f.service.correct(f.request, f.rowId, correctionInput());
  const source = await f.service.source(f.request, f.rowId, result.attempts[0].id, raw);
  return JSON.parse(JSON.stringify({ before, result, source })) as { before: typeof before; result: typeof result; source: typeof source };
}
