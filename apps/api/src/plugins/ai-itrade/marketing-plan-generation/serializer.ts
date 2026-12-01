import { ServiceUnavailableException } from "@nestjs/common";
import type { SourcePage } from "../marketing-plan/types";
import type { PlanGenerationBinding, PlanGenerationDetail, PlanGenerationExport, PlanGenerationPage, PlanGenerationSummary } from "./owner.port";

/** Binding metadata is projected, never a second generation/result/runtime serializer. */
export function serializePlanGenerationBinding(binding: PlanGenerationBinding, generation: { id: string; recordId: string; enterpriseId: string; sourceRevision: number }): PlanGenerationBinding {
  if (!binding || binding.generationId !== generation.id || binding.recordId !== generation.recordId
    || binding.enterpriseId !== generation.enterpriseId || binding.sourceRevision !== generation.sourceRevision
    || !Array.isArray(binding.sources) || !binding.sources.length || binding.sources.length > 3) {
    throw new ServiceUnavailableException("Marketing plan generation binding unavailable");
  }
  return { generationId: binding.generationId, recordId: binding.recordId, enterpriseId: binding.enterpriseId,
    sourceRevision: binding.sourceRevision, planId: binding.planId, planRevision: binding.planRevision,
    taskDigest: binding.taskDigest, planVersionDigest: binding.planVersionDigest, requestDigest: binding.requestDigest,
    boundAt: new Date(binding.boundAt).toISOString(), inputMode: binding.inputMode, sources: binding.sources.map(s => ({
      sourceId: s.sourceId, kind: s.kind, documentId: s.documentId, sourceRevision: s.sourceRevision,
      publicationId: s.publicationId, title: s.title, contentSha256: s.contentSha256, authorMemberId: s.authorMemberId,
      fileId: s.fileId, fileChecksum: s.fileChecksum, parserVersion: s.parserVersion,
      pages: s.pages.map((p: SourcePage) => ({ page: p.page, start: p.start, end: p.end })),
    })) };
}
export function serializePlanGenerationDetail(value: PlanGenerationDetail): PlanGenerationDetail {
  return { generation: value.generation, versions: value.versions, planBinding: serializePlanGenerationBinding(value.planBinding, value.generation) };
}
export function serializePlanGenerationSummary(value: PlanGenerationSummary): PlanGenerationSummary {
  const { planBinding, ...generation } = value;
  return { ...generation, planBinding: serializePlanGenerationBinding(planBinding, generation) };
}
export function serializePlanGenerationPage(value: PlanGenerationPage): PlanGenerationPage {
  return { items: value.items.map(serializePlanGenerationSummary), total: value.total, page: value.page, pageSize: value.pageSize };
}
export function serializePlanGenerationExport(value: PlanGenerationExport): PlanGenerationExport {
  return { format: value.format, exportedAt: value.exportedAt, generation: value.generation, source: value.source,
    version: value.version, planBinding: serializePlanGenerationBinding(value.planBinding, value.generation) };
}
