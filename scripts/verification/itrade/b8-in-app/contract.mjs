// Pure acceptance contracts: importing this file performs no IO.
export const contractSha = '801e7b4b4124caa2c2a22f9cdd2efe6801f312d0';
export const notice = Object.freeze({ title: '任务状态已更新', body: '你的任务状态已更新，请返回任务页面查看。' });
export const inboxPath = '/client/notifications/in-app';
export const artifactName = 'B8-in-app-http.json';
export const requiredTests = Object.freeze([
  'real-reviewed-business-source', 'original-outbox-job-provider-receipt', 'original-source-delivery-audits', 'failed-review-does-not-deliver',
  'own-list-detail', 'unread-filter', 'read-idempotence', 'read-filter-refresh', 'real-relogin-restores-read',
  'anonymous-rejected', 'admin-token-rejected', 'cross-user-existing-uuid-rejected', 'strict-dto-rejected',
  'invalid-uuid-rejected', 'origin-rejected', 'disabled-account-rejected', 'restored-account-old-session-rejected',
  'revoked-original-session-rejected', 'disabled-original-plugin-rejected', 'read-audit-failure-rolls-back',
  'real-wrong-project-token-rejected', 'cross-project-existing-resource-rejected',
]);
export const key = value => typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(value);
export const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
export const cookieShape = value => typeof value === 'string' && /^ai_itrade_test_client_session=[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value);
export const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export function demand(pass) { if (!pass) throw new Error('ACCEPTANCE_CONTRACT_FAILED'); }
export function parseArguments(args) {
  const allowed = ['--execute', '--reviewed-state-fixtures', '--reviewed-audit-fault'];
  demand(args.includes('--execute') && new Set(args).size === args.length && args.every(arg => allowed.includes(arg)));
  return { stateFixtures: args.includes('--reviewed-state-fixtures'), auditFault: args.includes('--reviewed-audit-fault') };
}
export function exactKeys(value, keys) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    && same(Object.keys(value).sort(), [...keys].sort());
}
export function validDate(value) { return typeof value === 'string' && Number.isFinite(Date.parse(value)); }
export function assertSummary(item) {
  demand(exactKeys(item, ['id', 'title', 'createdAt', 'readAt']) && uuid(item.id) && item.title === notice.title
    && validDate(item.createdAt) && (item.readAt === null || validDate(item.readAt)));
}
export function assertDetail(item, messageId) {
  demand(exactKeys(item, ['id', 'title', 'body', 'createdAt', 'readAt']) && item.id === messageId && item.body === notice.body);
  assertSummary({ id: item.id, title: item.title, createdAt: item.createdAt, readAt: item.readAt });
}
export function assertPage(data, page, pageSize, filter) {
  demand(exactKeys(data, ['items', 'total', 'page', 'pageSize']) && Array.isArray(data.items)
    && Number.isSafeInteger(data.total) && data.total >= 0 && data.page === page && data.pageSize === pageSize
    && data.items.length <= pageSize && data.items.length <= data.total);
  for (const item of data.items) { assertSummary(item); demand(filter === 'all' || (filter === 'unread' ? item.readAt === null : item.readAt !== null)); }
  demand(new Set(data.items.map(item => item.id)).size === data.items.length);
  for (let i = 1; i < data.items.length; i++) {
    const previous = data.items[i - 1], current = data.items[i];
    demand(Date.parse(previous.createdAt) > Date.parse(current.createdAt)
      || (previous.createdAt === current.createdAt && previous.id > current.id));
  }
}
export function assertSafeError(body, raw, correlationId, secrets = []) {
  // Inbox uses Foundation's original AuthExceptionFilter, with CID in the HTTP header.
  // The caller verifies that header separately; do not invent an iTrade error envelope.
  demand(body?.data === null && (body.error?.correlationId === correlationId ||
    (exactKeys(body, ['success', 'data', 'message']) && body.success === false &&
      ['Invalid credentials or authorization', 'Permission denied', 'Management state conflict', 'Resource expired',
        'Resource not found', 'Service unavailable', 'Invalid request'].includes(body.message))));
  demand(!raw.includes(notice.title) && !raw.includes(notice.body)
    && !/(?:Bearer\s+|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+|<script|postgres(?:ql)?:\/\/|PrismaClient|SQLSTATE|\$queryRaw|INSERT\s+INTO|SELECT\s+.+\s+FROM)/i.test(raw));
  for (const value of secrets) if (typeof value === 'string' && value.length >= 8) demand(!raw.includes(value));
}
export function jobState(status) {
  if (status === 'completed') return 'SUCCEEDED';
  if (['failed', 'dead', 'cancelled'].includes(status)) return 'FAILED';
  if (['pending', 'running', 'retry'].includes(status)) return 'WAIT';
  return 'INVALID';
}
export function recognitionIdsFromArtifact(value) {
  demand(value && Array.isArray(value.records));
  return [...new Set(value.records.map(row => row?.recognitionId).filter(key))];
}
export function resultStatus(checks, notReady = false) {
  if (checks.some(row => row.status === 'FAIL' || row.status === 'CLEANUP_REQUIRED')) return 'FAIL';
  if (notReady) return 'NOT_READY';
  return requiredTests.every(name => checks.some(row => row.name === name && row.status === 'PASS')) ? 'PASS' : 'INCOMPLETE';
}
// Only authored labels, allowlisted IDs, statuses and counts can enter the artifact.
const idFields = ['correlationId', 'eventId', 'jobId', 'messageId', 'memberId', 'recordId', 'recognitionId', 'runId', 'traceId'];
export function safeRow(row) {
  demand(key(row.name) && ['PASS', 'FAIL', 'NOT_RUN', 'NOT_READY', 'CLEANUP_REQUIRED', 'REMOVED'].includes(row.status));
  const out = { name: row.name, status: row.status };
  for (const field of idFields) if (row[field] !== undefined) {
    demand(field === 'correlationId' ? key(row[field]) : typeof row[field] === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(row[field]));
    out[field] = row[field];
  }
  for (const field of ['count', 'httpStatus', 'retryAfterSeconds', 'attempts']) if (row[field] !== undefined) {
    demand(Number.isSafeInteger(row[field]) && row[field] >= 0); out[field] = row[field];
  }
  return out;
}
