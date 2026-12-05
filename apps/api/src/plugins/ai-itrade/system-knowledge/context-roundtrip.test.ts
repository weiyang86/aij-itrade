import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { redactAiExternalText } from "../../aij-ai/deepseek-provider";
import { chatOutput, decodeContextIdentifier, originalRunInputHash, persistedContext, protectedContext, redactContextData,
  restorePersistedContext, type FrozenChatContext } from "./chat-context";
import { SYSTEM_DOMAINS, type SystemCitation, type SystemSearchResult } from "./types";

const enterpriseId = "12345678-1234-4abc-8def-123456789012";
const citation = (patch: Partial<SystemCitation> = {}): SystemCitation => ({
  domain: "trade-documents", id: "12345678-4321-4abc-8def-123456789012", title: "付款约定 alice@example.test", excerpt:
    "付款日期 2026-12-05，联系 alice@example.test，预约号 123456789012；信用凭据 Bearer synthetic-token-only",
  source: "已保存贸易报告", href: `/ai-itrade/trade-documents?enterpriseId=${enterpriseId}&recordId=12345678-4321-4abc-8def-123456789012`,
  savedAt: "2026-12-05T01:02:03.000Z", operatedAt: "2026-12-05T01:02:03.000Z", revision: 1, synthetic: true,
  citationId: "trade-documents:12345678-4321-4abc-8def-123456789012", ...patch,
});
const evidence = (c: SystemCitation): SystemSearchResult => ({ citations: [c], coverage: [{ domain: c.domain, status: "searched" }], references: [] });
const frozen = (result: SystemSearchResult): FrozenChatContext => ({ version: 1, enterpriseId, requestHash: "a".repeat(64),
  retrievalQuery: "付款约定", ancestors: [], ...result });
const stored = (input: Readonly<Record<string, string>>) => Object.fromEntries(Object.entries(input).map(([k, v]) => [k, redactAiExternalText(v)]));

test("protected structures survive the ORIGINAL whole-input masker while dates/email/numbers/credentials stay masked", () => {
  const c = citation({ revision: 1234567890, file: { originalName: "alice@example.test.pdf", mimeType: "application/pdf", size: 1234567890, status: "active" } });
  const result = evidence(c), contextJson = protectedContext({ ...frozen(result), version: 2, ancestors: [enterpriseId] });
  assert.equal(redactAiExternalText(contextJson), contextJson);
  const wire = JSON.parse(contextJson);
  assert.equal(decodeContextIdentifier(wire.enterpriseId), enterpriseId);
  assert.equal(decodeContextIdentifier(wire.citations[0].id), c.id);
  assert.equal(decodeContextIdentifier(wire.citations[0].href), c.href);
  assert.equal(decodeContextIdentifier(wire.requestHash), "a".repeat(64));
  assert.match(wire.citations[0].citationId, /^[a-z]+$/);
  assert.match(wire.citations[0].excerpt, /\[EMAIL\]|\[NUMBER\]|\[CREDENTIAL\]/);
  for (const v of ["alice@example.test", "2026-12-05", "123456789012", "synthetic-token-only"]) assert.ok(!contextJson.includes(v), v);
  assert.equal(wire.citations[0].file.size, "[NUMBER]");
  const input = { question: "付款约定", contextJson, historyJson: JSON.stringify(redactContextData([{ role: "user", content: "alice@example.test 123456789012" }])) };
  const admitted = stored(input), envelope = persistedContext(admitted.contextJson, enterpriseId);
  const restored = restorePersistedContext(envelope, result, admitted, originalRunInputHash(input));
  assert.equal(restored.citations[0].id, c.id); assert.equal(restored.citations[0].href, c.href);
  assert.deepEqual(chatOutput(redactAiExternalText(JSON.stringify({ answer: "按资料回答。", citationIds: [wire.citations[0].citationId] })), restored).citationIds, [c.citationId]);
  assert.throws(() => persistedContext(contextJson, "another-enterprise"), NotFoundException);
});

test("structural knowledge version/digest/reference fields are preserved without encoding source bodies", () => {
  const c = citation({ domain: "knowledge", citationId: "knowledge:12345678-4321-4abc-8def-123456789012" });
  const result: SystemSearchResult = { ...evidence(c), references: [{ citationId: c.citationId!, documentId: c.id, kind: "private",
    sourceRevision: 1234567890, sourceDigest: "1234567890abcdef".repeat(4), authorMemberId: enterpriseId }] };
  const contextJson = protectedContext(frozen(result)), input = { question: "付款约定", contextJson, historyJson: "[]" };
  assert.equal(redactAiExternalText(contextJson), contextJson);
  const wire = JSON.parse(contextJson);
  assert.equal(decodeContextIdentifier(wire.references[0].sourceRevision), "1234567890");
  assert.equal(decodeContextIdentifier(wire.references[0].sourceDigest), "1234567890abcdef".repeat(4));
  assert.ok(!wire.citations[0].excerpt.includes("alice@example.test"));
  assert.deepEqual(restorePersistedContext(persistedContext(contextJson, enterpriseId), result, input, originalRunInputHash(input)).references, result.references);
  const changed = { ...result, references: [{ ...result.references[0], sourceDigest: "b".repeat(64) }] };
  assert.throws(() => restorePersistedContext(persistedContext(contextJson, enterpriseId), changed, input, originalRunInputHash(input)), NotFoundException);
});

test("legacy redacted UUID/date/email/number context is recovered only when its exact original owner input hash agrees", () => {
  // Credentials at a JSON-string boundary could corrupt legacy JSON under the old owner. This fixture uses a valid legacy string.
  const c = citation({ excerpt: "付款日期 2026-12-05；联系 alice@example.test；预约号 123456789012。" }), result = evidence(c);
  const original = { question: "付款约定", contextJson: JSON.stringify(frozen(result)), historyJson: "[]" }, input = stored(original);
  const before = structuredClone(input), envelope = persistedContext(input.contextJson, enterpriseId);
  assert.match(input.contextJson, /\[NUMBER\]|\[EMAIL\]/);
  assert.notEqual(JSON.parse(input.contextJson).enterpriseId, enterpriseId);
  const restored = restorePersistedContext(envelope, result, input, originalRunInputHash(original));
  assert.equal(restored.version, 1); assert.equal(restored.citations[0].href, c.href);
  const output = redactAiExternalText(JSON.stringify({ answer: "付款按原约定安排。", citationIds: [c.citationId] }));
  assert.deepEqual(chatOutput(output, restored).citationIds, [c.citationId]);
  assert.deepEqual(input, before, "recovery must never edit old input/output/snapshot");
  for (const wrong of [undefined, "b".repeat(64)]) assert.throws(() => restorePersistedContext(envelope, result, input, wrong), NotFoundException);
});

test("the legacy eight-key, seven-domain, twelve-citation shape recovers mixed intact/damaged IDs in original order", () => {
  const citations = Array.from({ length: 12 }, (_, i) => {
    const id = i === 0 ? "18f9fab3-7fea-412a-8d8a-9ed4cedeb1e3" : `12345678-1234-4a${i.toString(16).padStart(2, "a")}-8def-123456789012`;
    return citation({ id, citationId: `trade-documents:${id}`, title: `合成报告 ${i}`, excerpt: "付款联系人 alice@example.test；日期 2026-12-05。",
      href: `/ai-itrade/trade-documents?enterpriseId=${enterpriseId}&recordId=${id}` });
  });
  const result: SystemSearchResult = { citations, coverage: SYSTEM_DOMAINS.map(domain => ({ domain, status: "limited" })), references: [] };
  const original = { question: "付款约定", contextJson: JSON.stringify(frozen(result)), historyJson: "[]" }, input = stored(original);
  const wire = JSON.parse(input.contextJson); assert.equal(Object.keys(wire).length, 8); assert.equal(wire.coverage.length, 7);
  assert.equal(wire.citations[0].id, citations[0].id); assert.match(wire.citations[1].id, /\[NUMBER\]/);
  const restored = restorePersistedContext(persistedContext(input.contextJson, enterpriseId), { ...result, citations: [...citations].reverse() }, input, originalRunInputHash(original));
  assert.deepEqual(restored.citations.map(c => c.id), citations.map(c => c.id));
  assert.deepEqual(chatOutput(JSON.stringify({ answer: "依据这十二份合成报告。", citationIds: wire.citations.map((c: { citationId: string }) => c.citationId) }), restored).citationIds,
    citations.map(c => c.citationId));
});

test("legacy missing, changed, PII-only-changed or ambiguous sources fail closed before any model I/O", () => {
  const c = citation({ excerpt: "付款联系人 alice@example.test，日期 2026-12-05。" }), result = evidence(c);
  const original = { question: "付款约定", contextJson: JSON.stringify(frozen(result)), historyJson: "[]" }, input = stored(original);
  const envelope = persistedContext(input.contextJson, enterpriseId), ownerHash = originalRunInputHash(original);
  for (const current of [{ ...result, citations: [] }, evidence({ ...c, excerpt: "付款条件已经变化。" }),
    evidence({ ...c, excerpt: c.excerpt.replace("alice@example.test", "bob@example.test") })]) {
    assert.throws(() => restorePersistedContext(envelope, current, input, ownerHash), NotFoundException);
  }
  const a = citation({ id: "12345678901", citationId: "trade-documents:12345678901", href: "/ai-itrade/trade-documents?recordId=12345678901", excerpt: "相同正文。" });
  const b = { ...a, id: "12345678902", citationId: "trade-documents:12345678902", href: "/ai-itrade/trade-documents?recordId=12345678902" };
  const orig = { question: "付款约定", contextJson: JSON.stringify(frozen(evidence(a))), historyJson: "[]" }, old = stored(orig);
  assert.deepEqual(JSON.parse(redactAiExternalText(JSON.stringify(a))), JSON.parse(redactAiExternalText(JSON.stringify(b))));
  assert.throws(() => restorePersistedContext(persistedContext(old.contextJson, enterpriseId), { ...evidence(a), citations: [a, b] }, old, originalRunInputHash(orig)), NotFoundException);
});

test("model JSON remains strict and unknown/duplicate aliases cannot create public sources", () => {
  const c = citation(), result = evidence(c), contextJson = protectedContext(frozen(result));
  const input = { question: "付款约定", contextJson, historyJson: "[]" };
  const restored = restorePersistedContext(persistedContext(contextJson, enterpriseId), result, input, originalRunInputHash(input));
  const alias = JSON.parse(contextJson).citations[0].citationId;
  for (const raw of ["not-json", JSON.stringify({ answer: "x", citationIds: ["unknown"] }), JSON.stringify({ answer: "x", citationIds: [c.citationId] }),
    JSON.stringify({ answer: "x", citationIds: [alias, alias] }), JSON.stringify({ answer: "x", citationIds: [alias], filename: "fake.pdf" })]) {
    assert.throws(() => chatOutput(raw, restored), ServiceUnavailableException);
  }
});
