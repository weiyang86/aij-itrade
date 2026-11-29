import assert from 'node:assert/strict';

export const BASE = '/client/plugins/ai-itrade/enterprise-knowledge';
export const GENERIC = '/client/ai/knowledge';
export const ARTIFACT = '.artifacts/itrade-test/B11-knowledge-acceptance.json';
export const AGENT = 'itrade-enterprise-knowledge-v1';
export const PROMPT = 'itrade-enterprise-knowledge/v1';
export const LIMITS = Object.freeze({ questions: 3, refreshes: 8, delayMs: 5000, http: 240, slots: 32, nanos: '1000000000' });
export const TOPICS = Object.freeze([
  { code: 'compliance', name: '贸易合规', terms: 'compliance checklist', text: '贸易合规：本合成清单要求人工核对发票与装箱单；不构成法规结论。' },
  { code: 'market', name: '海外市场', terms: 'overseas market', text: '海外市场：本合成调研仅记录样品访谈计划；不是真实市场行情。' },
  { code: 'operations', name: '贸易经营', terms: 'trade operations', text: '贸易经营：本合成流程要求人工复核交付节点与回款记录；不提供经营预测。' },
]);
export const NOT_RUN = Object.freeze([
  '真实退出重登、会话失效由root安排；工具复用原有效会话，不清登录限流',
  '7天过期/清理：未提供仅限本次新问题的原owner清理入口，不改旧问题时间或数据',
  '模拟供应商超时/unknown/格式故障：仅工具目标检查，不作为真实供应商结果',
  '浏览器、最新法规、真实行情、向量、OCR、PDF、行业数据库与10GB导入均未验收',
]);

export function parseArguments(argv) {
  assert.ok(Array.isArray(argv));
  if (!argv.length || (argv.length === 1 && argv[0] === '--help')) return { execute: false, questions: false };
  assert.ok(argv.length <= 2 && argv[0] === '--execute' && (argv.length === 1 || argv[1] === '--questions'),
    'Usage: main.mjs [--execute [--questions]]');
  return { execute: true, questions: argv.length === 2 };
}
export function identifier(value) {
  assert.equal(typeof value, 'string'); assert.match(value, /^[A-Za-z0-9_-]{1,128}$(?![\s\S])/); return value;
}
export function queryString(enterpriseId, extra = {}) {
  return '?' + new URLSearchParams({ enterpriseId: identifier(enterpriseId), ...extra }).toString();
}
export function assertLocations(source, expectedContent) {
  assert.equal(source.content, expectedContent); assert.ok(source.locations?.length > 0);
  for (const location of source.locations) {
    assert.ok(Number.isSafeInteger(location.start) && Number.isSafeInteger(location.end));
    assert.ok(location.start >= 0 && location.end > location.start && location.end <= expectedContent.length);
    assert.equal(expectedContent.slice(location.start, location.end), location.text);
  }
}
export function assertSearch(result, documents) {
  assert.equal(result.result, 'EVIDENCE_FOUND'); assert.equal(result.refusalCode, null);
  assert.ok(result.citations.length > 0 && result.citations.length <= 5);
  for (const citation of result.citations) {
    const doc = documents.get(citation.documentId); assert.ok(doc, 'Only this invocation synthetic sources may match');
    assert.equal(citation.updatedAt, doc.updatedAt); assert.equal(citation.documentCode, doc.documentCode);
    assertLocations({ ...citation, content: doc.content }, doc.content);
  }
}
export function assertNoNewRuns(before, after) {
  for (const key of ['runs', 'reservations']) assert.equal(after[key], before[key], key + ' increased on a read-only operation');
}
export function assertBudget(counts, needed = 0) {
  assert.ok(Number.isSafeInteger(counts.reservations) && counts.reservations >= 0 && counts.reservations + needed <= LIMITS.slots);
  assert.ok(Number.isSafeInteger(counts.batchSlots) && counts.batchSlots >= 0 && counts.batchSlots + needed <= 8);
  assert.ok(BigInt(counts.hardLimitNanos) > 0n && BigInt(counts.hardLimitNanos) <= BigInt(LIMITS.nanos));
  assert.ok(BigInt(counts.usedNanos) >= 0n && BigInt(counts.usedNanos) <= BigInt(counts.hardLimitNanos));
  if (needed) assert.ok(BigInt(counts.usedNanos) < BigInt(counts.hardLimitNanos), 'No remaining original budget');
}
export function questionAllowance() {
  const topics = new Set();
  return topic => {
    assert.ok(TOPICS.some(row => row.code === topic));
    assert.ok(!topics.has(topic) && topics.size < LIMITS.questions, 'At most one submit per topic; never resend POST');
    topics.add(topic);
  };
}
export function assertHttpCapacity(requests) {
  assert.ok(requests.length < LIMITS.http, 'Bounded HTTP request ceiling');
}
export function safeRequest(row) {
  return { name: row.name, method: row.method, path: row.path.split('?')[0], correlationId: row.correlationId,
    status: row.status, expected: row.expected, pass: row.pass === true };
}
export function failureCode(error) {
  if (String(error?.message).startsWith('ORIGINAL_RATE_LIMIT_')) return 'RATE_LIMIT_STOP';
  return ['NOT_CONNECTED', 'PENDING_TIMEOUT', 'PROVIDER_FAILED', 'FORMDATA_UNAVAILABLE', 'ASSERTION_FAILED'].includes(error?.code)
    ? error.code : 'CHECK_FAILED';
}
