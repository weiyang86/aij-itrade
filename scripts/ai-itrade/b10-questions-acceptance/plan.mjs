import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

export const METRICS = Object.freeze(['marketing-tasks', 'marketing-results', 'trade-documents',
  'recognized-documents', 'review-reports', 'campaign-drafts']);
export const QUESTIONS = Object.freeze({ q1: { days: 7, metrics: METRICS },
  q2: { days: 30, metrics: METRICS.slice(0, 2) }, q3: { days: 30, metrics: METRICS.slice(2, 4) },
  q4: { days: 30, metrics: METRICS.slice(4) }, q5: { days: 90, metrics: METRICS } });
export const BASE = '/client/plugins/ai-itrade/business-questions';
export const PLAN = Object.freeze([
  { id: 'anonymous', expected: 401, routes: ['list', 'detail', 'export'] },
  { id: 'cross-enterprise', expected: 403, routes: ['list', 'detail', 'export'], layer: 'original-gate' },
  { id: 'forged-enterprise', expected: 403, routes: ['list', 'detail', 'export'], layer: 'original-gate' },
  { id: 'other-owner', expected: 404, routes: ['detail', 'export'], layer: 'owner-filter-after-gate' },
  { id: 'own-history', expected: 200, routes: ['list', 'detail'] },
  { id: 'own-export-permissions', expected: { allowed: 200, denied: 403 }, routes: ['enterprise-context', 'export'],
    required: ['admin-attachment', 'user-denied-without-attachment'] },
  { id: 'five-question-metrics', expected: 200, routes: ['detail', 'original-overview'], recompute: 'original-SQL-and-validator' },
  { id: 'same-key-replay', expected: 201, routes: ['create'], newModelCalls: 0 },
  { id: 'same-key-other-question', expected: 409, routes: ['create'], newModelCalls: 0 },
  { id: 'membership-revoked', expected: 403, routes: ['list', 'detail', 'export'], layer: 'original-gate' },
  { id: 'source-assignment-revoked', expected: 403, routes: ['list', 'detail', 'export'], layer: 'saved-source-authorization' },
]);
export function id(value) { assert.equal(typeof value, 'string'); assert.match(value, /^[A-Za-z0-9_-]{1,128}$(?![\s\S])/); return value; }
function member(value) { assert.ok(Number.isSafeInteger(value) && value >= 0 && value < 100); return value; }
export function validateReference(ref, h) {
  assert.equal(ref.instanceId, h.owner.instanceId); assert.equal(ref.projectId, h.projectId);
  assert.ok(Array.isArray(ref.slots)); assert.equal(ref.slots.length, 5);
  assert.deepEqual(ref.slots.map(s => s.questionId).sort(), Object.keys(QUESTIONS));
  assert.equal(new Set(ref.slots.map(s => s.id)).size, 5);
  for (const s of ref.slots) {
    id(s.id); id(s.enterpriseId); id(s.runId); id(h.actor(member(s.member)).id);
    assert.equal(typeof s.requestKey, 'string'); assert.match(s.requestKey, /^[\x21-\x7e]{16,128}$(?![\s\S])/);
  }
  const a = ref.acceptance; assert.ok(a && typeof a === 'object');
  member(a.ownerPeerMember); member(a.crossEnterpriseMember); id(a.crossEnterpriseId); id(a.forgedEnterpriseId);
  for (const name of ['membership', 'assignment']) {
    const r = a[name]; assert.ok(r); id(r.slotId); id(r.memberId);
    const s = ref.slots.find(slot => slot.id === r.slotId); assert.ok(s); assert.equal(h.actor(s.member).id, r.memberId);
  }
  id(a.assignment.sourceRecordId);
  const owned = ref.slots.find(s => s.id === a.assignment.slotId);
  assert.notEqual(h.actor(a.ownerPeerMember).id, h.actor(owned.member).id);
  assert.notEqual(a.crossEnterpriseId, ref.slots[0].enterpriseId);
  assert.notEqual(h.actor(a.crossEnterpriseMember).id, h.actor(ref.slots[0].member).id);
  return ref;
}
export function bindingHash(projectId, enterpriseId, memberId, requestKey) {
  return createHash('sha256').update(JSON.stringify([projectId, enterpriseId, memberId, requestKey])).digest('hex');
}
export function assertBinding(row, slot, h) {
  assert.ok(row); assert.equal(row.id, slot.id); assert.equal(row.projectId, h.projectId);
  assert.equal(row.enterpriseId, slot.enterpriseId); assert.equal(row.memberId, h.actor(slot.member).id);
  assert.equal(row.ownerMemberId, row.memberId); assert.equal(row.kind, 'business-question');
  assert.equal(row.parentStatus, 'active'); assert.equal(row.synthetic, true);
  assert.equal(row.status, 'succeeded'); assert.equal(row.runId, slot.runId); id(row.traceId);
  assert.equal(row.idempotencyKey, bindingHash(h.projectId, slot.enterpriseId, row.memberId, slot.requestKey));
  assert.equal(row.questionId, slot.questionId); assert.equal(row.promptVersion, 'itrade-business-questions/v1');
}
export function assertDetail(detail, slot) {
  const { question: q, snapshot: s, answer: a } = detail;
  assert.equal(q.id, slot.id); assert.equal(q.enterpriseId, slot.enterpriseId); assert.equal(q.questionId, slot.questionId);
  assert.equal(q.runId, slot.runId); id(q.traceId); assert.equal(q.status, 'succeeded'); assert.equal(q.errorCode, null);
  assert.equal(q.days, QUESTIONS[slot.questionId].days); assert.equal(s.days, q.days); assert.equal(s.synthetic, true);
  assert.equal(s.enterpriseId, q.enterpriseId); assert.equal(s.timeZone, 'Asia/Shanghai'); assert.equal(s.asOf, s.to);
  assert.equal(Date.parse(s.to) - Date.parse(s.from), q.days * 86400000);
  assert.deepEqual(s.metrics.map(m => m.id), QUESTIONS[slot.questionId].metrics);
  assert.ok(s.sources.length <= 10 && s.sourceRecordIds.length <= 500);
  assert.equal(new Set(s.sourceRecordIds).size, s.sourceRecordIds.length);
  for (const source of s.sources) { assert.ok(s.sourceRecordIds.includes(source.recordId)); assert.ok(source.title.length <= 160); }
  assert.ok(a && typeof a.summary === 'string' && a.summary.length <= 600 && !/[0-9０-９]/u.test(a.summary));
  assert.equal(a.observations.length, s.metrics.length); assert.equal(new Set(a.observations.map(o => o.metricId)).size, s.metrics.length);
  for (const m of s.metrics) {
    assert.equal(m.status, 'ready'); assert.ok(Number.isSafeInteger(m.value) && m.value >= 0);
    assert.equal(a.observations.find(o => o.metricId === m.id)?.value, m.value);
  }
  for (const o of a.observations) assert.ok(typeof o.text === 'string' && o.text.length <= 300 && !/[0-9０-９]/u.test(o.text));
  assert.ok(Array.isArray(a.nextChecks) && a.nextChecks.length <= 3);
  for (const c of a.nextChecks) assert.ok(s.metrics.some(m => m.id === c.metricId) && typeof c.text === 'string' && c.text.length <= 300 && !/[0-9０-９]/u.test(c.text));
}
// Unit-tested compensation order. A failed mutation may have committed: recovery must inspect its marker/journal.
export async function temporaryChange({ prepare, apply, restore, complete }, action) {
  const state = await prepare();
  let attempted = false;
  try { attempted = true; await apply(state); return await action(); }
  finally { if (attempted) { await restore(state); await complete(state); } }
}
export function publicRequest(row) {
  return { name: row.name, method: row.method, path: row.path, correlationId: row.correlationId,
    status: row.status, expected: row.expected, pass: row.pass === true };
}
