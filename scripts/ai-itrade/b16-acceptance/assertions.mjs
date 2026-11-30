import assert from 'node:assert/strict';

export function exact(value, keys) {
  assert.ok(value && typeof value === 'object' && !Array.isArray(value));
  assert.deepEqual(Object.keys(value).sort(), [...keys].sort()); return value;
}
const id = value => assert.match(value, /^[A-Za-z0-9_-]{1,128}$/);
export function iso(value) { assert.equal(typeof value, 'string'); assert.equal(new Date(value).toISOString(), value); }
export function page(value, number, row = v => v) {
  exact(value, ['items', 'total', 'page', 'pageSize']);
  assert.equal(value.page, number); assert.equal(value.pageSize, 20);
  assert.ok(Number.isSafeInteger(value.total) && value.total >= 0 && Array.isArray(value.items));
  assert.ok(value.items.length <= 20 && value.items.length <= value.total);
  const items = value.items.map(row);
  assert.equal(new Set(items.map(v => v.id ?? v.sysUserId ?? v.enterpriseId)).size, items.length);
  return { ...value, items };
}
function person(value) { exact(value, ['sysUserId', 'displayName']); id(value.sysUserId); assert.ok(value.displayName.trim()); }
/** Independent allowlist oracle; Admin UI/native acceptance remains a separate root check. */
export function adminRequest(value) {
  exact(value, ['id', 'enterpriseId', 'workspaceId', 'applicant', 'target', 'requestedMode', 'reason', 'state', 'revision', 'createdAt', 'expiresAt', 'decision']);
  [value.id, value.enterpriseId, value.workspaceId].forEach(id); person(value.applicant); person(value.target);
  assert.notEqual(value.applicant.sysUserId, value.target.sysUserId); assert.equal(value.requestedMode, 'read');
  assert.ok(typeof value.reason === 'string' && value.reason.trim()); iso(value.createdAt); iso(value.expiresAt);
  assert.ok(Date.parse(value.expiresAt) > Date.parse(value.createdAt));
  assert.ok(['pending', 'approved', 'returned'].includes(value.state));
  assert.equal(value.revision, value.state === 'pending' ? 1 : 2);
  if (value.state === 'pending') assert.equal(value.decision, null);
  else {
    const d = exact(value.decision, ['reviewer', 'decision', 'reason', 'decidedAt']); person(d.reviewer);
    assert.equal(d.decision, value.state === 'approved' ? 'approve' : 'return');
    assert.ok(d.reason.trim()); iso(d.decidedAt);
    assert.ok(![value.target.sysUserId, value.applicant.sysUserId].includes(d.reviewer.sysUserId));
  }
  return value;
}
export function adminEnterprise(value) {
  exact(value, ['enterpriseId', 'name', 'workspaceId', 'synthetic']); id(value.enterpriseId); id(value.workspaceId);
  assert.ok(value.name.trim()); assert.equal(typeof value.synthetic, 'boolean'); return value;
}
export function adminTarget(value) { person(value); return value; }

export function immutable(kind, before, after) {
  const keys = kind === 'marketing' ? ['id', 'enterpriseId', 'campaignId', 'campaignRevision', 'taskId', 'generationId',
    'sourceTaskRevision', 'resultRevision', 'templateHash', 'template', 'synthetic', 'createdByMemberId', 'submittedByMemberId', 'submittedAt', 'current']
    : ['id', 'enterpriseId', 'documentId', 'sourceRevision', 'sourceDigest', 'purpose', 'scope', 'authorMemberId', 'applicantMemberId', 'createdAt', 'source', 'publication'];
  for (const key of keys) assert.deepEqual(after[key], before[key], 'B16_IMMUTABLE_' + key);
}

/** Raw envelopes, never an already unwrapped array or page. Accept no successful error envelope. */
export function responseContract(result, expected, seenCids, owner = 'plugin') {
  assert.ok(result && Number.isInteger(result.status));
  assert.ok((Array.isArray(expected) ? expected : [expected]).includes(result.status), 'B16_HTTP_STATUS_' + result.status);
  assert.equal(typeof result.correlationId, 'string'); assert.match(result.correlationId, /^[A-Za-z0-9_-]{1,160}$/);
  assert.ok(!seenCids.has(result.correlationId), 'B16_CID_REUSED'); seenCids.add(result.correlationId);
  const headers = new Headers(result.headers);
  assert.equal(headers.get('x-correlation-id'), result.correlationId);
  assert.match(headers.get('content-type') ?? '', /^application\/json(?:;|$)/);
  if (owner === 'plugin' || result.status < 400) assert.match(headers.get('cache-control') ?? '', /(?:^|,)\s*private(?:,|\s|$)/i);
  assert.match(headers.get('cache-control') ?? '', /(?:^|,)\s*no-store(?:,|\s|$)/i);
  const value = result.envelope;
  assert.ok(value && typeof value === 'object' && !Array.isArray(value));
  if (result.status < 400) {
    exact(value, ['success', 'data', 'message']); assert.equal(value.success, true); assert.equal(typeof value.message, 'string');
  } else {
    assert.equal(value.success, false); assert.equal(value.data, null); assert.equal(typeof value.message, 'string');
    assert.equal(headers.get('content-disposition'), null);
    if (owner === 'plugin') {
      exact(value, ['success', 'data', 'message', 'error']); exact(value.error, ['code', 'message', 'correlationId']);
      assert.match(value.error.code, /^[A-Z][A-Z0-9_]{0,63}$/); assert.equal(value.message, value.error.code);
      assert.equal(value.error.message, value.error.code); assert.equal(value.error.correlationId, result.correlationId);
      assert.equal(headers.get('x-aij-error-code'), value.error.code);
    }
    else {
      exact(value, ['success', 'data', 'message']);
      const messages = { 401: 'Invalid credentials or authorization', 403: 'Permission denied', 409: 'Management state conflict',
        410: 'Resource expired', 404: 'Resource not found', 503: 'Service unavailable' };
      assert.equal(value.message, messages[result.status] ?? 'Invalid request');
    }
  }
  return value.data;
}
