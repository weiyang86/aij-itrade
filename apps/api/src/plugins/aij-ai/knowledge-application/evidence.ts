import { knowledgeTerms, AI_KNOWLEDGE_RETRIEVAL_POLICY, retrieveKnowledgeEvidence } from "../ai-knowledge-retrieval";
import type { KnowledgeEvidence, KnowledgeLocation, KnowledgeSearch } from "./types";

export type EvidenceDocument = { id: string; documentCode: string; title: string; content: string; updatedAt: Date };

/** Match the original sentence selection and 400-codepoint budget, while keeping
 * each selected fragment's original UTF-16 offsets (joined excerpts are not slices).
 */
export function knowledgeLocations(content: string, query: string): KnowledgeLocation[] {
  const terms = knowledgeTerms(query).filter(term => content.normalize("NFKC").toLowerCase().includes(term));
  const sentences: KnowledgeLocation[] = [];
  let offset = 0;
  for (const raw of content.split(/(?<=[。.!?！？;；\n])/u)) {
    const text = raw.trim();
    if (text) {
      const start = offset + raw.indexOf(text);
      sentences.push({ start, end: start + text.length, text });
    }
    offset += raw.length;
  }
  const selected = sentences.filter(item => terms.some(term => item.text.normalize("NFKC").toLowerCase().includes(term))).slice(0, 3);
  const fallback = content.trim();
  const fragments = selected.length ? selected : [{ start: content.indexOf(fallback), end: content.indexOf(fallback) + fallback.length, text: fallback }];
  let remaining = AI_KNOWLEDGE_RETRIEVAL_POLICY.maximumExcerptCharacters;
  const locations: KnowledgeLocation[] = [];
  for (const fragment of fragments) {
    if (locations.length) remaining -= 1; // original excerpt's joining space
    if (remaining <= 0) break;
    const text = Array.from(fragment.text).slice(0, remaining).join("");
    if (text) locations.push({ start: fragment.start, end: fragment.start + text.length, text });
    remaining -= Array.from(text).length;
  }
  return locations;
}

export function applicationEvidence(query: string, documents: readonly EvidenceDocument[]): KnowledgeSearch {
  const result = retrieveKnowledgeEvidence(query, documents);
  const byId = new Map(documents.map(row => [row.id, row]));
  const citations: KnowledgeEvidence[] = result.citations.map(citation => {
    const row = byId.get(citation.documentId)!;
    return { ...citation, updatedAt: row.updatedAt.toISOString(), locations: knowledgeLocations(row.content, query) };
  });
  return { ...result, citations };
}
