import { NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { redactAiExternalText } from "../../aij-ai/deepseek-provider";
import type { SystemKnowledgeQueryDto } from "./dto";
import { SYSTEM_DOMAINS, type SystemCitation, type SystemCoverage, type SystemSearchResult, type SystemSourceSelector } from "./types";
import { citationId } from "./sources.service";
import { SYSTEM_KNOWLEDGE_CHAT_AGENT_CODE } from "./chat-prompt";

export type FrozenChatContext = SystemSearchResult & Readonly<{
  version: 1 | 2; enterpriseId: string; requestHash: string; retrievalQuery: string; ancestors: readonly string[];
  /** RAM-only mapping from exactly what the model saw to currently authorized public IDs. */
  aliases?: Readonly<Record<string, string>>;
}>;
export const requestHash = (d: SystemKnowledgeQueryDto) => createHash("sha256").update(JSON.stringify({
  query: d.query, history: d.history ?? [], continuation: d.continuation ?? null,
})).digest("hex");
const unavailable = (): never => { throw new NotFoundException({ code: "SYSTEM_KNOWLEDGE_SOURCE_UNAVAILABLE" }); };
const hash = (v: unknown) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
/** Exact catalog-agent formula from AiCenterRunService.submitSource; the original Run column is authoritative. */
export const originalRunInputHash = (input: Readonly<Record<string, string>>) => hash([
  SYSTEM_KNOWLEDGE_CHAT_AGENT_CODE, Object.entries(input).sort(([a], [b]) => a.localeCompare(b)),
]);
const alphabet = "abcdefghijklmnop";
/** Structural identifiers/digests only. Never use this encoding for body, names, history or other PII. */
export function encodeContextIdentifier(value: string): string {
  return "z" + Buffer.from(value, "utf8").toString("hex").replace(/[0-9a-f]/g, c => alphabet[parseInt(c, 16)]);
}
export function decodeContextIdentifier(value: unknown): string {
  if (typeof value !== "string" || !/^z[a-p]+$/.test(value) || value.length % 2 !== 1 || value.length > 8001) return unavailable();
  const hex = value.slice(1).replace(/[a-p]/g, c => alphabet.indexOf(c).toString(16));
  const result = Buffer.from(hex, "hex").toString("utf8");
  if (encodeContextIdentifier(result) !== value) return unavailable();
  return result;
}
export const modelCitationId = (c: SystemSourceSelector) => "source" + createHash("sha256").update(citationId(c)).digest("hex")
  .replace(/[0-9a-f]/g, x => alphabet[parseInt(x, 16)]);
/** Quoted numeric data and per-value masking prevent the original whole-string masker breaking JSON syntax. */
export function redactContextData(value: unknown): unknown {
  if (typeof value === "string" || typeof value === "number") return redactAiExternalText(String(value));
  if (Array.isArray(value)) return value.map(redactContextData);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redactContextData(v)]));
  return value;
}
function protectedCitation(c: SystemCitation) {
  return { ...redactContextData(c) as Record<string, unknown>, id: encodeContextIdentifier(c.id),
    href: encodeContextIdentifier(c.href), citationId: modelCitationId(c) };
}
function protectedReferences(result: SystemSearchResult) {
  return result.references.map(r => {
    const c = result.citations.find(c => citationId(c) === r.citationId);
    if (!c) return unavailable();
    return Object.fromEntries(Object.entries(r).map(([k, v]) => [k, k === "citationId" ? modelCitationId(c) :
      ["documentId", "authorMemberId", "publicationId", "sourceDigest", "sourceRevision"].includes(k) ? encodeContextIdentifier(String(v)) : redactContextData(v)]));
  });
}
export function protectedContext(frozen: FrozenChatContext): string {
  const value = JSON.stringify({ version: 2, enterpriseId: encodeContextIdentifier(frozen.enterpriseId), requestHash: encodeContextIdentifier(frozen.requestHash),
    retrievalQuery: redactAiExternalText(frozen.retrievalQuery), ancestors: frozen.ancestors.map(encodeContextIdentifier),
    citations: frozen.citations.map(protectedCitation), coverage: redactContextData(frozen.coverage), references: protectedReferences(frozen) });
  if (value.length > 48000 || redactAiExternalText(value) !== value) throw new ServiceUnavailableException({ code: "MODEL_CONTEXT_LIMIT" });
  return value;
}
type Envelope = Readonly<{ version: 1 | 2; enterpriseId: string; requestHash: string; retrievalQuery: string; ancestors: readonly string[];
  citations: readonly Record<string, unknown>[]; coverage: readonly SystemCoverage[]; references: readonly unknown[];
  selectors: readonly SystemSourceSelector[]; raw: Record<string, unknown>; json: string }>;
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
export function persistedContext(value: unknown, enterpriseId: string): Envelope {
  if (typeof value !== "string" || value.length > 48000 || value.includes("\0")) return unavailable();
  let c: Record<string, unknown>;
  try { c = JSON.parse(value); } catch { return unavailable(); }
  if (!object(c) || Object.keys(c).length !== 8 || Object.keys(c).some(k => !["version", "enterpriseId", "requestHash", "retrievalQuery", "ancestors", "citations", "coverage", "references"].includes(k)) ||
      (c.version !== 1 && c.version !== 2) || typeof c.requestHash !== "string" || typeof c.enterpriseId !== "string" ||
      typeof c.retrievalQuery !== "string" || !c.retrievalQuery.trim() || c.retrievalQuery.length > 500 ||
      !Array.isArray(c.citations) || c.citations.length > 12 || !Array.isArray(c.coverage) || c.coverage.length > 7 ||
      !Array.isArray(c.references) || c.references.length > 12 || !Array.isArray(c.ancestors) || c.ancestors.length > 3) return unavailable();
  const version = c.version as 1 | 2, scope = version === 2 ? decodeContextIdentifier(c.enterpriseId) : c.enterpriseId;
  const fingerprint = version === 2 ? decodeContextIdentifier(c.requestHash) : c.requestHash;
  if ((version === 2 ? scope !== enterpriseId : scope !== redactAiExternalText(enterpriseId)) ||
      (version === 2 ? !/^[a-f0-9]{64}$/.test(fingerprint) : !/^(?:[a-f0-9]|\[NUMBER\]){1,128}$/.test(fingerprint))) return unavailable();
  const ancestors = c.ancestors.map(v => version === 2 ? decodeContextIdentifier(v) : v);
  if (ancestors.some(v => typeof v !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(v))) return unavailable();
  const selectors: SystemSourceSelector[] = [], seen = new Set<string>();
  for (const row of c.citations) {
    if (!object(row) || !SYSTEM_DOMAINS.includes(row.domain as SystemSourceSelector["domain"]) || typeof row.id !== "string" || row.id.length > 300 ||
        typeof row.citationId !== "string" || seen.has(row.citationId) || typeof row.title !== "string" || typeof row.excerpt !== "string" || row.excerpt.length > 4800 ||
        typeof row.href !== "string" || row.href.length > 8001 || typeof row.source !== "string" || typeof row.synthetic !== "boolean") return unavailable();
    seen.add(row.citationId);
    const id = version === 2 ? decodeContextIdentifier(row.id) : row.id;
    if (version === 2 && (!/^[A-Za-z0-9_-]{1,128}$/.test(id) || row.citationId !== modelCitationId({ domain: row.domain as SystemSourceSelector["domain"], id }))) return unavailable();
    if (/^[A-Za-z0-9_-]{1,128}$/.test(id)) selectors.push({ domain: row.domain as SystemSourceSelector["domain"], id });
  }
  for (const v of c.coverage) if (!object(v) || !SYSTEM_DOMAINS.includes(v.domain as SystemSourceSelector["domain"]) || !["searched", "limited"].includes(String(v.status))) return unavailable();
  return { version, enterpriseId, requestHash: fingerprint, retrievalQuery: c.retrievalQuery, ancestors: ancestors as string[],
    citations: c.citations as Record<string, unknown>[], coverage: c.coverage as SystemCoverage[], references: c.references, selectors, raw: c, json: value };
}
function originalRedacted(value: unknown): unknown {
  try { return JSON.parse(redactAiExternalText(JSON.stringify(value))); } catch { return unavailable(); }
}
/** Retain original key order: contextJson itself is an exact string in the original owner request hash. */
function restoreShape(template: unknown, value: unknown): unknown {
  if (Array.isArray(template) && Array.isArray(value)) return template.map((t, i) => restoreShape(t, value[i]));
  if (object(template) && object(value)) return Object.fromEntries(Object.keys(template).map(k => [k, restoreShape(template[k], value[k])]));
  return value;
}
export function restorePersistedContext(envelope: Envelope, current: SystemSearchResult, input: Readonly<Record<string, string>>, ownerHash: unknown): FrozenChatContext {
  if (typeof ownerHash !== "string" || !/^[a-f0-9]{64}$/.test(ownerHash)) return unavailable();
  const selected: SystemCitation[] = [], aliases: Record<string, string> = {};
  for (const captured of envelope.citations) {
    const matches = current.citations.filter(c => isDeepStrictEqual(envelope.version === 2 ? protectedCitation(c) : originalRedacted(c), captured));
    if (matches.length !== 1) return unavailable();
    const c = matches[0], publicId = citationId(c), alias = captured.citationId as string;
    if (selected.some(v => citationId(v) === publicId) || Object.hasOwn(aliases, alias)) return unavailable();
    selected.push(c); aliases[alias] = publicId;
  }
  const references = selected.flatMap(c => current.references.filter(r => r.citationId === citationId(c)));
  const result = { citations: selected, coverage: envelope.coverage, references };
  let fingerprint = envelope.requestHash;
  if (envelope.version === 2) {
    if (!isDeepStrictEqual(protectedReferences(result), envelope.references) || originalRunInputHash(input) !== ownerHash ||
        Object.values(input).some(v => redactAiExternalText(v) !== v)) return unavailable();
  } else {
    if (!isDeepStrictEqual(originalRedacted(references), envelope.references)) return unavailable();
    // A damaged service fingerprint can be reconstructed only for a plain initial question, and still needs the full original owner hash.
    if (!/^[a-f0-9]{64}$/.test(fingerprint)) {
      if (envelope.ancestors.length) return unavailable();
      let history;
      try { history = JSON.parse(input.historyJson); } catch { return unavailable(); }
      fingerprint = requestHash({ enterpriseId: envelope.enterpriseId, query: input.question, requestKey: "legacy-hash-check", history });
      if (redactAiExternalText(fingerprint) !== envelope.requestHash) return unavailable();
    }
    const rebuilt = { ...envelope.raw, enterpriseId: envelope.enterpriseId,
      requestHash: fingerprint, citations: envelope.citations.map((c, i) => restoreShape(c, selected[i])), references: restoreShape(envelope.references, references) };
    const contextJson = JSON.stringify(rebuilt);
    if (redactAiExternalText(contextJson) !== envelope.json || originalRunInputHash({ ...input, contextJson }) !== ownerHash) return unavailable();
  }
  return { version: envelope.version, enterpriseId: envelope.enterpriseId, requestHash: fingerprint, retrievalQuery: envelope.retrievalQuery,
    ancestors: envelope.ancestors, ...result, aliases };
}
export function frozenContext(value: unknown, enterpriseId: string): FrozenChatContext {
  const fail = (): never => { throw new ServiceUnavailableException({ code: "SYSTEM_KNOWLEDGE_CONTEXT_INVALID" }); };
  if (typeof value !== "string" || value.length > 48000 || value.includes("\0")) return fail();
  let c: FrozenChatContext;
  try { c = JSON.parse(value) as FrozenChatContext; } catch { return fail(); }
  if (!c || Object.keys(c).length !== 8 || Object.keys(c).some(k => !["version", "enterpriseId", "requestHash", "retrievalQuery", "ancestors", "citations", "coverage", "references"].includes(k)) ||
      c.version !== 1 || c.enterpriseId !== enterpriseId || !/^[a-f0-9]{64}$/.test(c.requestHash) ||
      typeof c.retrievalQuery !== "string" || !c.retrievalQuery.trim() || c.retrievalQuery.length > 500 ||
      !Array.isArray(c.citations) || c.citations.length > 12 || !Array.isArray(c.coverage) || c.coverage.length > 7 ||
      !Array.isArray(c.references) || c.references.length > 12 || !Array.isArray(c.ancestors) || c.ancestors.length > 3 ||
      c.ancestors.some(id => typeof id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(id))) return fail();
  const ids = new Set<string>();
  for (const s of c.citations) {
    if (!s || !SYSTEM_DOMAINS.includes(s.domain) || !/^[A-Za-z0-9_-]{1,128}$/.test(s.id) || s.citationId !== citationId(s) ||
        ids.has(s.citationId) || typeof s.title !== "string" || typeof s.excerpt !== "string" || s.excerpt.length > 2400 ||
        typeof s.href !== "string" || !s.href.startsWith("/") || typeof s.source !== "string" || typeof s.synthetic !== "boolean") return fail();
    ids.add(s.citationId);
  }
  for (const r of c.references) if (!r || !ids.has(r.citationId) || !["private", "shared", "unified"].includes(r.kind) ||
      typeof r.documentId !== "string" || r.citationId !== `knowledge:${r.documentId}`) return fail();
  for (const v of c.coverage) if (!v || !SYSTEM_DOMAINS.includes(v.domain) || !["searched", "limited"].includes(v.status)) return fail();
  return c;
}
export function chatOutput(text: unknown, frozen: FrozenChatContext) {
  const fail = (): never => { throw new ServiceUnavailableException({ code: "MODEL_RESULT_INVALID" }); };
  if (typeof text !== "string" || Buffer.byteLength(text) > 64000) return fail();
  let v: Record<string, unknown>;
  try { v = JSON.parse(text) as Record<string, unknown>; } catch { return fail(); }
  if (!v || Array.isArray(v) || Object.keys(v).length !== 2 || typeof v.answer !== "string" || !v.answer.trim() || v.answer.length > 10000 ||
      v.answer.includes("\0") || !Array.isArray(v.citationIds) || v.citationIds.length > 12 || new Set(v.citationIds).size !== v.citationIds.length ||
      v.citationIds.some(id => typeof id !== "string")) return fail();
  const aliases = frozen.aliases ?? Object.fromEntries(frozen.citations.map(c => [frozen.version === 2 ? modelCitationId(c) : citationId(c), citationId(c)]));
  const ids = v.citationIds.map(id => Object.hasOwn(aliases, id) ? aliases[id as string] : fail());
  if (new Set(ids).size !== ids.length) return fail();
  return { answer: v.answer.trim(), citationIds: ids };
}
