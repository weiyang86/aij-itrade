import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

export const sha256 = value => createHash('sha256').update(value, 'utf8').digest('hex');
const keys = (value, expected) => assert.deepEqual(Object.keys(value).sort(), [...expected].sort());
const id = value => assert.match(value, /^[A-Za-z0-9_-]{1,128}$/);
const hash = value => assert.match(value, /^[a-f0-9]{64}$/);
const integer = (value, min, max) => assert.ok(Number.isSafeInteger(value) && value >= min && value <= max);

/** Additional acceptance assertions, never a replacement for the production decoder. */
export function assertCorrection(value, { row, batchId, post = false } = {}) {
  assert.ok(value && typeof value === 'object' && !Array.isArray(value));
  keys(value, ['row', 'originalInputAvailable', 'maxAttempts', 'resolved', 'attempts', ...(post ? ['idempotentReplay'] : [])]);
  keys(value.row, ['rowId', 'batchId', 'rowNumber', 'inputDigest', 'originalStatus', 'errorCode']);
  id(value.row.rowId); id(value.row.batchId); hash(value.row.inputDigest);
  integer(value.row.rowNumber, 1, 10);
  assert.equal(value.row.originalStatus, 'invalid');
  assert.equal(value.row.errorCode, 'INVALID_DOCUMENT_FIELDS');
  assert.equal(value.originalInputAvailable, false); assert.equal(value.maxAttempts, 3);
  assert.equal(typeof value.resolved, 'boolean');
  if (post) assert.equal(typeof value.idempotentReplay, 'boolean');
  assert.ok(Array.isArray(value.attempts)); assert.ok(value.attempts.length <= 3);
  for (const [index, attempt] of value.attempts.entries()) {
    keys(attempt, ['id', 'attemptNumber', 'inputDigest', 'status', 'documentId', 'revision', 'checksum', 'errorCode', 'createdAt']);
    id(attempt.id); hash(attempt.inputDigest); assert.equal(attempt.attemptNumber, index + 1);
    assert.equal(new Date(attempt.createdAt).toISOString(), attempt.createdAt);
    if (attempt.status === 'failed') {
      assert.equal(attempt.documentId, null); assert.equal(attempt.revision, null); assert.equal(attempt.checksum, null);
      assert.equal(attempt.errorCode, 'INVALID_DOCUMENT_FIELDS');
    } else {
      assert.ok(['imported', 'duplicate'].includes(attempt.status)); id(attempt.documentId);
      integer(attempt.revision, 1, Number.MAX_SAFE_INTEGER); hash(attempt.checksum); assert.equal(attempt.errorCode, null);
    }
  }
  assert.equal(new Set(value.attempts.map(a => a.id)).size, value.attempts.length);
  const successful = value.attempts.filter(a => a.status !== 'failed');
  assert.ok(successful.length <= 1); assert.equal(value.resolved, successful.length === 1);
  if (value.resolved) assert.equal(value.attempts.at(-1), successful[0]);
  if (row) {
    assert.equal(value.row.rowId, row.id); assert.equal(value.row.rowNumber, row.rowNumber);
    assert.equal(value.row.inputDigest, row.inputDigest);
  }
  if (batchId) assert.equal(value.row.batchId, batchId);
  return value;
}

export function assertSource(value, detail, attempt, content) {
  keys(value, ['rowId', 'batchId', 'attemptId', 'documentId', 'documentCode', 'revision', 'checksum', 'title', 'content', 'savedAt', 'sourceState']);
  assert.equal(value.rowId, detail.row.rowId); assert.equal(value.batchId, detail.row.batchId);
  assert.equal(value.attemptId, attempt.id); assert.equal(value.documentId, attempt.documentId);
  assert.equal(value.revision, attempt.revision); assert.equal(value.checksum, attempt.checksum);
  assert.equal(value.sourceState, 'SAVED_VERSION'); assert.equal(sha256(value.content), attempt.checksum);
  assert.equal(new Date(value.savedAt).toISOString(), value.savedAt);
  if (content !== undefined) assert.equal(value.content, content);
  return value;
}
