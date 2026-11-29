import { HttpException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { redactAiExternalText } from "../../aij-ai/deepseek-provider";
import type { KnowledgeModelInput, PreparedKnowledgeQuestion } from "./types";

export type KnowledgeProjectionScope = Readonly<{ projectId: string; enterpriseId: string; workspaceId: string; memberId: string }>;
type ProviderEvidence = Readonly<{ excerptLimit: number; sources: readonly Readonly<{ source: string; excerpt: string }>[] }>;
const labels = ["a", "b", "c", "d", "e"] as const;
export function knowledgeFailure(status: number, code: string): never { throw new HttpException({ code, message: code }, status); }
export function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}
export function exactKeys(value: Record<string, unknown>, keys: readonly string[]) {
  return Object.keys(value).length === keys.length && keys.every(k => Object.hasOwn(value, k));
}
function prefix(value: string, limit: number) {
  let result = "";
  for (const point of value) { if (result.length + point.length > limit) break; result += point; }
  return result;
}
/** ALL saved sources remain represented. Only a declared prefix of each excerpt leaves the owner. */
export function projectKnowledgeInput(scope: KnowledgeProjectionScope, prepared: PreparedKnowledgeQuestion): KnowledgeModelInput {
  const evidence = prepared.evidence;
  if (evidence.result !== "EVIDENCE_FOUND" || evidence.refusalCode !== null || evidence.citations.length < 1 || evidence.citations.length > 5 ||
      evidence.citations.length !== prepared.sources.length || new Set(evidence.citations.map(s => s.documentId)).size !== evidence.citations.length ||
      new Set(prepared.sources.map(s => s.documentId)).size !== prepared.sources.length ||
      evidence.citations.some(c => !prepared.sources.some(s => s.documentId === c.documentId && s.updatedAt === c.updatedAt && Number.isSafeInteger(s.revision) && s.revision > 0))) {
    knowledgeFailure(409, "KNOWLEDGE_EVIDENCE_INVALID");
  }
  const questionText = redactAiExternalText(prepared.query);
  if (!questionText.trim() || questionText.length > 2000 || questionText.includes("\0")) knowledgeFailure(400, "KNOWLEDGE_INPUT_LIMIT");
  const excerpts = evidence.citations.map(c => redactAiExternalText(c.excerpt));
  if (excerpts.some(e => !e.trim() || e.includes("\0"))) knowledgeFailure(409, "KNOWLEDGE_EVIDENCE_INVALID");
  // Escaped JSON can be longer than its excerpts. Reduce every prefix equally, never drop a source.
  for (let excerptLimit = 300; excerptLimit >= 64; excerptLimit--) {
    const payload: ProviderEvidence = { excerptLimit, sources: excerpts.map((e, i) => ({ source: labels[i], excerpt: prefix(e, excerptLimit) })) };
    const evidenceJson = JSON.stringify(payload);
    if (evidenceJson.length > 2000) continue;
    // Original admission and compileAgent both redact again. Require a fixed point, so validation
    // below uses exactly the same text the provider sees (including escaped quotes/backslashes).
    if (redactAiExternalText(evidenceJson) !== evidenceJson || redactAiExternalText(questionText) !== questionText) knowledgeFailure(400, "KNOWLEDGE_INPUT_REDACTION_INVALID");
    return Object.freeze({ idempotencyKey: createHash("sha256").update(JSON.stringify([
      "itrade-enterprise-knowledge-v1", scope.projectId, scope.workspaceId, scope.enterpriseId, scope.memberId, prepared.questionId
    ])).digest("hex"), input: Object.freeze({ questionText, evidenceJson }) });
  }
  return knowledgeFailure(400, "KNOWLEDGE_INPUT_LIMIT");
}
export function copyKnowledgeModelInput(raw: KnowledgeModelInput): KnowledgeModelInput {
  const value = record(raw), input = record(value?.input);
  if (!value || !exactKeys(value, ["idempotencyKey", "input"]) || typeof value.idempotencyKey !== "string" || !/^[a-f0-9]{64}$/.test(value.idempotencyKey) ||
      !input || !exactKeys(input, ["questionText", "evidenceJson"]) || [input.questionText, input.evidenceJson].some(v =>
        typeof v !== "string" || !v.trim() || v.length > 2000 || v.includes("\0") || redactAiExternalText(v) !== v)) knowledgeFailure(400, "KNOWLEDGE_MODEL_INPUT_INVALID");
  let evidence: Record<string, unknown> | undefined;
  try { evidence = record(JSON.parse(input.evidenceJson as string)); } catch { /* local rejection */ }
  if (!evidence || !exactKeys(evidence, ["excerptLimit", "sources"]) || !Number.isInteger(evidence.excerptLimit) ||
      (evidence.excerptLimit as number) < 64 || (evidence.excerptLimit as number) > 300 || !Array.isArray(evidence.sources) || evidence.sources.length < 1 || evidence.sources.length > 5 ||
      evidence.sources.some((raw, i) => { const s = record(raw); return !s || !exactKeys(s, ["source", "excerpt"]) || s.source !== labels[i] ||
        typeof s.excerpt !== "string" || !s.excerpt.trim() || s.excerpt.length > (evidence!.excerptLimit as number); })) knowledgeFailure(400, "KNOWLEDGE_MODEL_INPUT_INVALID");
  return { idempotencyKey: value.idempotencyKey, input: { questionText: input.questionText as string, evidenceJson: input.evidenceJson as string } };
}
/** Strict JSON grammar for this small schema also rejects duplicate object keys. */
export function parseKnowledgeAnswer(text: unknown, input: KnowledgeModelInput): string {
  if (typeof text !== "string" || Buffer.byteLength(text) > 16000) return knowledgeFailure(409, "KNOWLEDGE_MODEL_FORMAT_INVALID");
  // JSON.parse alone silently accepts duplicate keys. Match exact schema order-independently
  // with a tokenizer, checking every object's keys before parsing the values.
  let at = 0;
  const whitespace = () => { while (/[ \r\n\t]/.test(text[at] ?? "") && at < text.length) at++; };
  const parse = (): unknown => {
    whitespace();
    if (text[at] === '"') {
      const start = at++;
      while (at < text.length) { if (text[at++] === "\\") { at++; continue; } if (text[at - 1] === '"') return JSON.parse(text.slice(start, at)); }
      throw new Error();
    }
    if (text[at] === "{") {
      at++; const result: Record<string, unknown> = Object.create(null); whitespace();
      if (text[at] === "}") { at++; return result; }
      for (;;) {
        if (text[at] !== '"') throw new Error();
        const key = parse(); if (typeof key !== "string" || Object.hasOwn(result, key)) throw new Error();
        whitespace(); if (text[at++] !== ":") throw new Error(); result[key] = parse(); whitespace();
        if (text[at] === "}") { at++; return result; }
        if (text[at++] !== ",") throw new Error(); whitespace();
      }
    }
    if (text[at] === "[") {
      at++; const result: unknown[] = []; whitespace();
      if (text[at] === "]") { at++; return result; }
      for (;;) { result.push(parse()); whitespace(); if (text[at] === "]") { at++; return result; } if (text[at++] !== ",") throw new Error(); }
    }
    throw new Error(); // This schema has no numbers, booleans or null.
  };
  try {
    const value = record(parse()); whitespace();
    const supplied = JSON.parse(input.input.evidenceJson) as ProviderEvidence;
    if (at !== text.length || !value || !exactKeys(value, ["answer", "citations"]) || typeof value.answer !== "string" ||
        !value.answer.trim() || value.answer.length > 1500 || value.answer.includes("\0") || Buffer.byteLength(value.answer) > 8000 ||
        !Array.isArray(value.citations) || !value.citations.length || value.citations.length > supplied.sources.length) throw new Error();
    const used = new Set<string>();
    for (const raw of value.citations) {
      const c = record(raw);
      if (!c || !exactKeys(c, ["source", "quote"]) || typeof c.source !== "string" || used.has(c.source) || typeof c.quote !== "string" ||
          !supplied.sources.some(s => s.source === c.source && s.excerpt === c.quote)) throw new Error();
      used.add(c.source);
    }
    return value.answer.trim();
  } catch { return knowledgeFailure(409, "KNOWLEDGE_MODEL_FORMAT_INVALID"); }
}
