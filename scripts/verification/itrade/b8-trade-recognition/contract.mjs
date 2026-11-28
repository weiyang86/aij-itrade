// Pure acceptance assertions: importing this file never loads configuration or credentials.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

export const agentCode = 'itrade-trade-recognition-v1';
export const promptVersion = 'itrade-trade-recognition/v1';
export const contractSha = '024b508fdc2b058fa3bd69e989f2ea3752ff269d';
export const types = Object.freeze(['contract', 'packing-list', 'invoice']);
export const hash = value => createHash('sha256').update(value).digest('hex');
export const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? value instanceof Date ? value.toISOString() : Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
export const same = (a, b) => JSON.stringify(canonical(a)) === JSON.stringify(canonical(b));
export function safeRejection(body, correlationId, target) {
  if (body?.data !== null) return false;
  if (body.error?.correlationId === correlationId) return true;
  // Foundation auth endpoints retain their original filter; the caller also checks the CID header.
  return ['/client/auth/me', '/client/auth/login'].includes(target)
    && same(Object.keys(body).sort(), ['data', 'message', 'success'])
    && body.success === false && body.message === 'Invalid credentials or authorization';
}
export const scopedKey = (project, enterprise, workspace, record, member, key) =>
  hash(JSON.stringify([project, enterprise, workspace, record, member, key]));
export function parseArguments(args) {
  assert.ok(same(args, ['--execute']) || same(args, ['--execute', '--live-models']));
  return { liveModels: args.includes('--live-models') };
}
export function source(type, instance) {
  assert.ok(types.includes(type));
  const heading = { contract: 'Synthetic sales contract', 'packing-list': 'Synthetic packing list', invoice: 'Synthetic invoice' }[type];
  const text = `${heading} B8-${hash(instance).slice(0, 16)}\n纯合成资料 🧪\nSeller: Synthetic Exporter A\nBuyer: Synthetic Importer B\nProduct: Steel valves\nQuantity: 12 cartons\nAmount: USD 1200\nDelivery: Shanghai to Singapore\nReference: SYNTHETIC-2026-001\n`;
  assert.ok(text.length < 6000);
  return { documentType: type, text, fields: [] };
}
function exact(value, keys) {
  assert.ok(value && typeof value === 'object' && !Array.isArray(value));
  assert.ok(Object.keys(value).every(key => keys.includes(key)));
}
function text(value, max) { assert.ok(typeof value === 'string' && value.trim() && value.length <= max && !value.includes('\0')); }
export function validateSuggestion(suggestion, savedDraft) {
  exact(suggestion, ['documentType', 'summary', 'fields']);
  assert.equal(suggestion.documentType, savedDraft.documentType);
  text(suggestion.summary, 2000);
  assert.ok(Array.isArray(suggestion.fields) && suggestion.fields.length >= 1 && suggestion.fields.length <= 16);
  const ids = new Set();
  for (const field of suggestion.fields) {
    exact(field, ['id', 'label', 'value', 'quote', 'occurrence', 'start', 'end']);
    text(field.id, 128); assert.match(field.id, /^[A-Za-z0-9_-]+$/); assert.ok(!ids.has(field.id)); ids.add(field.id);
    text(field.label, 80); text(field.value, 4000); text(field.quote, 4000);
    assert.ok(Number.isSafeInteger(field.occurrence) && field.occurrence >= 1);
    // Advance ONE UTF-16 code unit, preserving overlapping matches and one-based occurrence.
    let position = -1;
    for (let i = 0; i < field.occurrence; i++) {
      position = savedDraft.text.indexOf(field.quote, position + 1); assert.ok(position >= 0);
    }
    assert.equal(field.start, position); assert.equal(field.end, position + field.quote.length);
    assert.equal(savedDraft.text.slice(field.start, field.end), field.quote);
  }
  return true;
}
export function manualReview(suggestion) {
  return { documentType: suggestion.documentType, summary: '人工复核：纯合成验收，已核对原文。',
    fields: suggestion.fields.map(({ id, label, value }) => ({ id, label, value })) };
}
export function validateReference(ref, identity) {
  assert.equal(ref.version, 1); assert.equal(ref.instanceId, identity.instanceId);
  assert.equal(ref.projectId, identity.projectId); assert.equal(ref.repository, identity.repository);
  assert.ok(Array.isArray(ref.slots) && ref.slots.length === 3);
  assert.deepEqual(ref.slots.map(slot => slot.type), types);
  const keys = new Set(); const runs = new Set();
  for (const slot of ref.slots) {
    assert.match(slot.key, /^[A-Za-z0-9_-]{16,128}$/); assert.ok(!keys.has(slot.key)); keys.add(slot.key);
    if (slot.runId) { assert.ok(!runs.has(slot.runId)); runs.add(slot.runId); }
    assert.equal(slot.sourceRevision, 1);
    exact(slot.evidence, ['idempotencyCid', 'auditReviewCid', 'auditSettleCid', 'auditReportCid']);
    for (const cid of Object.values(slot.evidence)) assert.match(cid, /^[A-Za-z0-9_-]{1,128}$/);
    for (const key of ['recordId', 'recognitionId', 'runId', 'traceId', 'reportId', 'enterpriseId', 'memberId']) {
      if (slot[key] !== undefined && slot[key] !== null) assert.match(slot[key], /^[A-Za-z0-9_-]{1,128}$/);
    }
  }
  assert.ok(runs.size <= 3);
  return true;
}
