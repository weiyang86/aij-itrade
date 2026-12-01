import { BadRequestException, ServiceUnavailableException } from "@nestjs/common";
import type { MarketingPlanSourcePort, PlanSourceContext } from "./ports";
import { planText, sha256 } from "./plan-content";
import type { PlanSourceBinding, ResolvedPlanSource, SourceSelector } from "./types";

const id = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{1,128}$(?![\s\S])/.test(v);
export function normalizedSelectors(values: readonly SourceSelector[]): SourceSelector[] {
  if (!Array.isArray(values) || values.length < 1 || values.length > 3) throw new BadRequestException("Select 1 to 3 saved sources");
  const seen = new Set<string>();
  return values.map(value => {
    if (!value || !["private", "shared"].includes(value.kind) || !id(value.documentId) || !Number.isSafeInteger(value.sourceRevision) ||
        value.sourceRevision < 1 || value.sourceRevision > 2147483646 || (value.kind === "private" ? value.publicationId !== undefined : !id(value.publicationId)) ||
        seen.has(value.documentId)) throw new BadRequestException("Invalid source selector");
    seen.add(value.documentId);
    return { kind: value.kind, documentId: value.documentId, sourceRevision: value.sourceRevision,
      ...(value.kind === "shared" ? { publicationId: value.publicationId! } : {}) };
  }).sort((a, b) => a.documentId < b.documentId ? -1 : a.documentId > b.documentId ? 1 : 0);
}
export function selectorFromBinding(binding: PlanSourceBinding): SourceSelector {
  return { kind: binding.kind, documentId: binding.documentId, sourceRevision: binding.sourceRevision,
    ...(binding.publicationId === null ? {} : { publicationId: binding.publicationId }) };
}
export function sourceBinding(source: ResolvedPlanSource): PlanSourceBinding {
  return { sourceId: source.documentId, kind: source.kind, documentId: source.documentId, sourceRevision: source.sourceRevision,
    publicationId: source.publicationId ?? null, title: source.title, contentSha256: source.contentSha256,
    authorMemberId: source.authorMemberId, fileId: source.fileId ?? null, fileChecksum: source.fileChecksum ?? null,
    parserVersion: source.parserVersion ?? null, pages: source.pages.map(p => ({ page: p.page, start: p.start, end: p.end })) };
}
export async function resolvePlanSources(port: MarketingPlanSourcePort, scope: PlanSourceContext, selectors: readonly SourceSelector[]): Promise<ResolvedPlanSource[]> {
  const resolved: ResolvedPlanSource[] = [];
  let units = 0;
  // Sequential owner locks keep deterministic order under the original transaction.
  for (const selector of normalizedSelectors(selectors)) {
    const source = structuredClone(await port.read(scope, selector));
    try {
      if (!source || source.kind !== selector.kind || source.documentId !== selector.documentId || source.sourceRevision !== selector.sourceRevision ||
          (source.publicationId ?? undefined) !== selector.publicationId || !id(source.authorMemberId) || !Array.isArray(source.pages) || source.pages.length > 20 ||
          !/^[a-f0-9]{64}$/.test(source.contentSha256) || sha256(source.content) !== source.contentSha256) throw new Error();
      planText(source.title, 300); planText(source.content, 50000);
      if (source.fileId != null && !id(source.fileId)) throw new Error();
      if (source.fileChecksum != null && !/^[a-f0-9]{64}$/.test(source.fileChecksum)) throw new Error();
      if (source.parserVersion != null) planText(source.parserVersion, 128);
      let previous = -1, previousPage = 0;
      for (const p of source.pages) {
        if (!Number.isSafeInteger(p.page) || p.page <= previousPage || !Number.isSafeInteger(p.start) || !Number.isSafeInteger(p.end) ||
            p.start < 0 || p.end < p.start || p.end > source.content.length || p.start < previous) throw new Error();
        previous = p.end; previousPage = p.page;
      }
    } catch { throw new ServiceUnavailableException({ code: "MARKETING_PLAN_SOURCE_INVALID" }); }
    units += source.content.length;
    if (units > 10000) throw new BadRequestException({ code: "MARKETING_PLAN_INPUT_TOO_LARGE", message: "Sources exceed 10000 UTF-16 units" });
    resolved.push(source);
  }
  return resolved;
}
