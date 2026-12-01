import { BadRequestException } from "@nestjs/common";
import { applicationEvidence, type EvidenceDocument } from "./evidence";
import { AI_KNOWLEDGE_RETRIEVAL_POLICY } from "../ai-knowledge-retrieval";
import type { KnowledgeIndexedSource, KnowledgeLocation, KnowledgeSearch } from "./types";

const uuid = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
export function indexedReference(raw: unknown): KnowledgeIndexedSource {
  const fail = (): never => { throw new BadRequestException("KNOWLEDGE_INDEX_REFERENCE_INVALID"); };
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return fail();
  const r = raw as Record<string, unknown>;
  if (r.mode !== "chunk-lexical/v1" || !uuid(r.indexId) || !Number.isSafeInteger(r.indexVersion) || Number(r.indexVersion) < 1 ||
    typeof r.sourceDigest !== "string" || !/^[a-f0-9]{64}$/.test(r.sourceDigest) || !Array.isArray(r.chunks) || r.chunks.length < 1 || r.chunks.length > 4) return fail();
  const chunks = r.chunks.map((value: unknown) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return fail();
    const c = value as Record<string, unknown>;
    if (!uuid(c.id) || !Number.isSafeInteger(c.start) || !Number.isSafeInteger(c.end) || Number(c.start) < 0 || Number(c.end) <= Number(c.start)) return fail();
    return { id: c.id, start: Number(c.start), end: Number(c.end) };
  });
  if (new Set(chunks.map(c => c.id)).size !== chunks.length || chunks.reduce((n, c) => n + c.end - c.start, 0) > 6000) return fail();
  return { mode: r.mode, indexId: r.indexId, indexVersion: Number(r.indexVersion), sourceDigest: r.sourceDigest, chunks };
}

/** Original evidence policy applied ONLY to actual persisted input ranges.
 * Offsets are translated back to the exact saved string; no full-document fallback. */
export function indexedApplicationEvidence(query: string, document: EvidenceDocument,
  ranges: readonly Readonly<{ start: number; end: number }>[]): KnowledgeSearch {
  const locations: KnowledgeLocation[] = [];
  let coverage = 0, remaining = AI_KNOWLEDGE_RETRIEVAL_POLICY.maximumExcerptCharacters;
  for (const range of [...ranges].sort((a, b) => a.start - b.start || a.end - b.end)) {
    if (!Number.isSafeInteger(range.start) || !Number.isSafeInteger(range.end) || range.start < 0 || range.end > document.content.length || range.end <= range.start) {
      throw new BadRequestException("KNOWLEDGE_INDEX_RANGE_INVALID");
    }
    const match = applicationEvidence(query, [{ ...document, content: document.content.slice(range.start, range.end) }]);
    if (match.result !== "EVIDENCE_FOUND") continue;
    coverage = Math.max(coverage, match.evidenceCoverage);
    for (const fragment of match.citations[0].locations) {
      if (locations.length >= 3 || remaining <= 0) break;
      const start = range.start + fragment.start;
      if (locations.some(p => start < p.end && start + fragment.text.length > p.start)) continue;
      const text = Array.from(fragment.text).slice(0, remaining).join("");
      const end = start + text.length;
      if (end > range.end || document.content.slice(start, end) !== text) throw new BadRequestException("KNOWLEDGE_INDEX_RANGE_INVALID");
      if (text) { locations.push({ start, end, text }); remaining -= Array.from(text).length + 1; }
    }
  }
  if (!locations.length) return { result: "REFUSED", refusalCode: "INSUFFICIENT_EVIDENCE", evidenceCoverage: 0, citations: [] };
  return { result: "EVIDENCE_FOUND", refusalCode: null, evidenceCoverage: coverage, citations: [{ documentId: document.id,
    documentCode: document.documentCode, title: document.title, excerpt: locations.map(p => p.text).join(" "),
    evidenceCoverage: coverage, updatedAt: document.updatedAt.toISOString(), locations }] };
}
