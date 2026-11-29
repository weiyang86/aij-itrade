import assert from 'node:assert/strict';

export const stages = Object.freeze([
  'ready', 'sessions-and-saved-source', 'publication-rejections', 'publication-happy',
  'public-and-private-acl', 'form-validation', 'concurrent-normalized-dedupe', 'follow-up-cas',
  'duplicate-preserves-follow-up', 'current-session-read', 'csv-export', 'assignment-access-and-revocation',
  'audit-rollback', 'withdrawal', 'stale-approved-version', 'sql-bindings-and-history', 'cid-audit',
  'no-model-accounting',
]);
export const executionPolicy = Object.freeze({
  actors: Object.freeze([0, 1, 2, 4]), maximumFreshLogins: 5, sessionRefresh: 'original-cache-probe-with-original-expiry-fallback',
  publicSubmissionRequests: 10, concurrentSubmissions: 2, retryOn429: false,
  assignmentKey: Object.freeze(['record_id', 'member_id']),
  retained: 'HTTP-created synthetic campaigns/reviews/publications/leads and original audit evidence',
  temporary: 'only newly inserted exact original assignment and CID-scoped audit trigger/function',
});
export function assertReceived(value) { assert.deepEqual(value, { received: true }); }
export function assertPublic(value, publication) {
  assert.deepEqual(Object.keys(value).sort(), ['body', 'ctaText', 'heading', 'publicationId', 'publishedAt', 'synthetic']);
  assert.deepEqual(value, { publicationId: publication.id, ...publication.template,
    synthetic: publication.synthetic, publishedAt: publication.publishedAt });
}

/** Independent CSV reader: validates the actual JSON-exported artifact, including quoted newlines. */
export function readCsv(csv) {
  assert.equal(typeof csv, 'string'); assert.ok(csv.startsWith('\ufeff')); assert.ok(csv.endsWith('\r\n'));
  const rows = []; let row = [], cell = '', quoted = false, closed = false;
  for (let i = 1; i < csv.length; i++) {
    const c = csv[i];
    if (quoted) {
      if (c === '"' && csv[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') { quoted = false; closed = true; }
      else cell += c;
    } else if (c === '"' && !closed && cell === '') quoted = true;
    else if (c === ',' && closed) { row.push(cell); cell = ''; closed = false; }
    else if (c === '\r' && csv[i + 1] === '\n' && closed) {
      row.push(cell); rows.push(row); row = []; cell = ''; closed = false; i++;
    } else assert.fail('B11_INVALID_CSV_STRUCTURE');
  }
  assert.equal(quoted, false); assert.equal(closed, false); assert.equal(cell, ''); assert.deepEqual(row, []);
  assert.ok(rows.length > 0); assert.ok(rows.every(r => r.length === rows[0].length));
  return rows;
}

export function finalStatus(checks, cleanup, failure) {
  return !failure && stages.every(name => checks.some(c => c.name === name && c.status === 'PASS'))
    && cleanup.every(c => c.status === 'REMOVED_EXACT' || c.status === 'NOT_CREATED') ? 'PASS' : 'FAIL';
}
