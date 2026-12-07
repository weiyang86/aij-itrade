import { validateBundle, digest, canonical } from './format.mjs';

// Original owners at cf14729: marketing-tasks/{dto,service}, trade-documents/{dto,service},
// enterprise-knowledge/{dto,service}, aij-ai/knowledge-application/owner,
// industry-catalog/{dto,fields,service}, files/client-files.{dto,service}.
// This adapter never owns authority, timestamps, AI execution or storage.
const BASE = '/client/plugins/ai-itrade';
const ROUTES = { marketing: `${BASE}/marketing-tasks`, trade: `${BASE}/trade-documents`,
  knowledge: `${BASE}/enterprise-knowledge/documents`, catalog: `${BASE}/industry-catalog/batches` };
const VERSION = 'ai-itrade-import-journal/v1';
const CATEGORIES = ['uploads', 'marketing', 'trade', 'knowledge', 'catalog', 'archives'];
const ID = /^[A-Za-z0-9_-]{1,128}$/;
const FILE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const KNOWLEDGE_ID = /^[a-z0-9]{20,32}$/;
const plain = v => v && typeof v === 'object' && !Array.isArray(v) && [Object.prototype, null].includes(Object.getPrototypeOf(v));
const same = (a, b) => canonical(a) === canonical(b);
const clone = v => JSON.parse(canonical(v));
const manual = op => ['marketing', 'trade', 'upload'].includes(op.kind);
const normalized = v => v.replaceAll('\r\n', '\n').trim().normalize('NFC');

function requireThat(condition, code) {
  if (!condition) throw Object.assign(new Error(code), { code });
}
function ownerText(value, maxChars, maxBytes) {
  requireThat(typeof value === 'string' && value.trim() && value.length <= maxChars &&
    Buffer.byteLength(value) <= maxBytes && Buffer.from(value).toString() === value && !value.includes('\0'), 'IMPORT_OWNER_TEXT_INVALID');
}
function targetBinding(target) {
  requireThat(plain(target) && plain(target.enterprise) && plain(target.enterprise.rights), 'IMPORT_TARGET_INVALID');
  const e = target.enterprise;
  requireThat([target.actorId, e.id, e.workspaceId].every(v => typeof v === 'string' && ID.test(v)), 'IMPORT_TARGET_ID_INVALID');
  requireThat(typeof e.synthetic === 'boolean' && e.rights.view === true && e.rights.operate === true, 'IMPORT_TARGET_ACCESS_REQUIRED');
  requireThat(typeof target.environment === 'string' && /^[a-z][a-z0-9-]{0,39}$/.test(target.environment), 'IMPORT_ENVIRONMENT_INVALID');
  const url = new URL(target.apiOrigin);
  requireThat(url.origin === target.apiOrigin && !url.username && !url.password &&
    (url.protocol === 'https:' || url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)), 'IMPORT_TARGET_ORIGIN_INVALID');
  return { actorId: target.actorId, enterpriseId: e.id, workspaceId: e.workspaceId, synthetic: e.synthetic,
    apiOrigin: target.apiOrigin, environment: target.environment };
}
function codeFor(bundle, target, category, row, part = 0) {
  // Original documentCode uniqueness is workspace-wide, even for documents hidden
  // by the current private enterprise/author scope. Namespace each intended owner.
  const namespace = [target.apiOrigin, target.enterpriseId, target.workspaceId, target.actorId];
  return 'migration-' + digest([bundle.source, namespace, category, row.sourceId, row.sourceRevision, part]).slice(0, 56);
}
const sourceOrder = (a, b) => a.sourceId < b.sourceId ? -1 : a.sourceId > b.sourceId ? 1 : 0;
function titleSlice(text) {
  const result = text.slice(0, 160);
  return /[\uD800-\uDBFF]/u.test(result.at(-1)) ? result.slice(0, -1) : result;
}
function validateUpload(a) {
  const b = Buffer.from(a.data, 'base64');
  // Mirror original client-files media signatures BEFORE any business write.
  let valid = false;
  if (a.mimeType === 'application/pdf') valid = b.length >= 12 && b.toString('ascii', 0, 5) === '%PDF-' && b.includes(Buffer.from('%%EOF'));
  if (a.mimeType === 'image/jpeg') valid = b.length >= 5 && b[0] === 255 && b[1] === 216 && b[2] === 255 && b.at(-2) === 255 && b.at(-1) === 217;
  if (a.mimeType === 'image/png') valid = b.length >= 20 && b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) && b.subarray(-12, -8).toString('ascii') === 'IEND';
  if (a.mimeType === 'image/webp') valid = b.length >= 20 && b.toString('ascii', 0, 4) === 'RIFF' && b.readUInt32LE(4) + 8 === b.length && b.toString('ascii', 8, 12) === 'WEBP';
  if (a.mimeType === 'text/plain') {
    try { new TextDecoder('utf-8', { fatal: true }).decode(b); valid = !b.includes(0); } catch { /* invalid UTF8 */ }
  }
  requireThat(valid, 'IMPORT_UPLOAD_CONTENT_INVALID');
  requireThat(a.originalName === a.originalName.normalize('NFC').trim().replace(/[. ]+$/u, '') &&
    [...a.originalName].length <= 160 && [...a.originalName].every(c => c.codePointAt(0) < 127 || c.codePointAt(0) > 159), 'IMPORT_UPLOAD_FILENAME_CHANGED');
}
function validateKnowledge(body) {
  requireThat(/^[a-z0-9][a-z0-9._-]{1,79}$/.test(body.documentCode), 'IMPORT_DOCUMENT_CODE_INVALID');
  ownerText(body.title, 160, 640); ownerText(body.content, 50000, 64 * 1024);
  // Original create trims these fields. Never silently promise byte fidelity for changed text.
  requireThat(body.title === body.title.trim() && body.content === body.content.trim(), 'IMPORT_OWNER_NORMALIZATION_REQUIRED');
}
function archiveOperations(bundle, target, category, row) {
  const text = canonical({ source: bundle.source, category, ...row });
  const chunks = [];
  for (let start = 0; start < text.length;) {
    let end = Math.min(start + 12000, text.length);
    if (end < text.length && /[\uD800-\uDBFF]/u.test(text[end - 1])) end--;
    chunks.push(text.slice(start, end)); start = end;
  }
  return chunks.map((chunk, index) => {
    const body = { enterpriseId: target.enterpriseId, documentCode: codeFor(bundle, target, 'archive-' + category, row, index),
      title: titleSlice(`历史归档 ${row.title || row.draft?.product || category} ${row.sourceId} ${index + 1}/${chunks.length}`),
      content: `历史迁移归档 / Historical migration archive\nThis is a source snapshot, not a new AI execution or live workflow.\nSource ${category}:${row.sourceId}, revision ${row.sourceRevision}; created ${row.createdAt}; updated ${row.updatedAt}.\nPart ${index + 1}/${chunks.length}; concatenate JSON fragments in order. Full source and attachments remain in the encrypted package.\n---BEGIN SOURCE JSON FRAGMENT---\n${chunk}\n---END SOURCE JSON FRAGMENT---` };
    validateKnowledge(body);
    return { operationKey: `archive:${category}:${row.sourceId}:${index}`, category: 'archives', kind: 'knowledge', body, desiredStatus: 'active' };
  });
}

/** Pure deterministic plan. No ports, identity writes, generation or publication. */
export function planImport(bundle, target) {
  validateBundle(bundle);
  const binding = targetBinding(target), operations = [];
  requireThat(!bundle.source.synthetic || binding.synthetic === true, 'IMPORT_SYNTHETIC_TARGET_REQUIRED');
  // Validate all trade-original assets, including an unreferenced one, before writing anything.
  for (const asset of bundle.assets.filter(a => a.role === 'trade-original')) validateUpload(asset);
  const usedFiles = new Set(bundle.records.trade.filter(r => r.sourceMode === 'file').map(r => r.fileKey));
  for (const key of [...usedFiles].sort()) operations.push({ operationKey: 'upload:' + key, category: 'uploads', kind: 'upload', assetKey: key });
  for (const category of ['marketing', 'trade', 'knowledge', 'catalog']) {
    for (const row of [...bundle.records[category]].sort(sourceOrder)) {
      const operationKey = `${category}:${row.sourceId}`;
      if (category === 'marketing') {
        requireThat(row.draft.product === row.draft.product.trim(), 'IMPORT_OWNER_NORMALIZATION_REQUIRED');
        const draft = { ...clone(row.draft), enterpriseId: binding.enterpriseId };
        operations.push({ operationKey, category, kind: category, body: { enterpriseId: binding.enterpriseId, draft, step: 1 } });
      } else if (category === 'trade') {
        requireThat(row.draft.fields.every(f => ID.test(f.id) && f.label === f.label.trim()), 'IMPORT_TRADE_FIELD_INVALID');
        operations.push({ operationKey, category, kind: category, uploadKey: row.sourceMode === 'file' ? 'upload:' + row.fileKey : null,
          body: { enterpriseId: binding.enterpriseId, sourceMode: row.sourceMode, draft: clone(row.draft), step: 1 } });
      } else {
        const body = { enterpriseId: binding.enterpriseId, documentCode: codeFor(bundle, binding, category, row), title: row.title, content: row.content };
        validateKnowledge(body);
        if (category === 'knowledge') operations.push({ operationKey, category, kind: category, body, desiredStatus: row.status });
        else {
          requireThat([row.title, row.content].every(v => normalized(v) === v && [...v].every(c => {
            const n = c.codePointAt(0); return (n >= 32 || n === 9 || n === 10) && (n < 127 || n > 159);
          })), 'IMPORT_CATALOG_NORMALIZATION_REQUIRED');
          requireThat(Buffer.byteLength(body.documentCode + body.title + body.content) <= 50 * 1024, 'IMPORT_CATALOG_SIZE');
          operations.push({ operationKey, category, kind: category, body: { ...body, format: 'text', industry: row.industry, theme: row.theme,
            idempotencyKey: codeFor(bundle, binding, 'catalog-key', row) } });
        }
      }
    }
  }
  for (const category of ['marketing', 'trade', 'knowledge', 'catalog', 'archives']) {
    for (const row of [...bundle.records[category]].sort(sourceOrder)) operations.push(...archiveOperations(bundle, binding, category, row));
  }
  const counts = Object.fromEntries(CATEGORIES.map(c => [c, operations.filter(op => op.category === c).length]));
  counts.operations = operations.length;
  const plan = { packageId: bundle.packageId, target: binding, counts, operations };
  return { ...plan, planHash: digest(plan) };
}

function query(target) { return '?enterpriseId=' + encodeURIComponent(target.enterpriseId); }
function validTargetId(op, id) {
  requireThat(typeof id === 'string' && (op.kind === 'knowledge' ? KNOWLEDGE_ID : op.kind === 'upload' ? FILE_ID : ID).test(id), 'IMPORT_RESPONSE_ID_INVALID');
  return id;
}
function readPath(op, id, target) { return `${ROUTES[op.kind]}/${validTargetId(op, id)}${query(target)}`; }
function bindingOf(plan) { return { packageId: plan.packageId, target: plan.target, planHash: plan.planHash }; }
async function journalState(journal, plan) {
  requireThat(journal && typeof journal.read === 'function' && typeof journal.write === 'function', 'IMPORT_JOURNAL_REQUIRED');
  const value = await journal.read();
  if (value === null) return { version: VERSION, binding: bindingOf(plan), entries: {} };
  requireThat(plain(value) && Object.keys(value).sort().join() === 'binding,entries,version' && value.version === VERSION &&
    same(value.binding, bindingOf(plan)) && plain(value.entries), 'IMPORT_JOURNAL_BINDING_MISMATCH');
  const state = clone(value), ops = new Map(plan.operations.map(op => [op.operationKey, op]));
  for (const [key, entry] of Object.entries(state.entries)) {
    requireThat(ops.has(key) && plain(entry) && Object.keys(entry).every(k => ['status', 'targetId', 'errorCode', 'expectedUpdatedAt', 'createdHere'].includes(k)) &&
      ['INFLIGHT', 'CREATED', 'UNKNOWN', 'CONFIRMED'].includes(entry.status) &&
      (entry.targetId === null || typeof entry.targetId === 'string') &&
      (entry.errorCode === undefined || /^[A-Z_]{1,80}$/.test(entry.errorCode)) &&
      (entry.createdHere === undefined || ops.get(key).kind === 'knowledge' && typeof entry.createdHere === 'boolean') &&
      (entry.expectedUpdatedAt === undefined || typeof entry.expectedUpdatedAt === 'string' && new Date(entry.expectedUpdatedAt).toISOString() === entry.expectedUpdatedAt), 'IMPORT_JOURNAL_INVALID');
    if (entry.targetId !== null) validTargetId(ops.get(key), entry.targetId);
    requireThat(!['CREATED', 'CONFIRMED'].includes(entry.status) || entry.targetId !== null, 'IMPORT_JOURNAL_INVALID');
    // Even an acknowledged id does not make a non-idempotent create safe to resend.
    if (manual(ops.get(key)) && entry.status !== 'CONFIRMED') entry.status = 'UNKNOWN';
  }
  uniqueMappings(state, plan);
  return state;
}
function uniqueMappings(state, plan) {
  for (const kind of ['upload', 'marketing', 'trade']) {
    const ids = plan.operations.filter(op => op.kind === kind).map(op => state.entries[op.operationKey]?.targetId).filter(Boolean);
    requireThat(new Set(ids).size === ids.length, 'IMPORT_MAPPING_ALREADY_USED');
  }
}
async function save(journal, state) { await journal.write(clone(state)); }
async function listKnowledge(client, target) {
  const items = [], seen = new Set(); let total;
  for (let page = 1; page <= 10000; page++) {
    const p = await client.json('GET', `${ROUTES.knowledge}${query(target)}&status=all&page=${page}&pageSize=100`);
    requireThat(plain(p) && Array.isArray(p.items) && Number.isSafeInteger(p.total) && p.total >= 0 && p.total <= 1000000 &&
      p.page === page && p.pageSize === 100 && p.items.length <= 100 && (total === undefined || total === p.total), 'IMPORT_KNOWLEDGE_PAGE_CHANGED');
    total = p.total;
    for (const item of p.items) {
      requireThat(plain(item) && KNOWLEDGE_ID.test(item.id) && item.workspaceId === target.workspaceId && !seen.has(item.id), 'IMPORT_KNOWLEDGE_SCOPE_INVALID');
      seen.add(item.id); items.push(item);
    }
    if (items.length === total) return items;
    requireThat(items.length < total && p.items.length === 100, 'IMPORT_KNOWLEDGE_PAGE_CHANGED');
  }
  throw Object.assign(new Error('IMPORT_KNOWLEDGE_PAGE_LIMIT'), { code: 'IMPORT_KNOWLEDGE_PAGE_LIMIT' });
}
function knowledgeMatch(op, doc, target, allowActive = false) {
  requireThat(plain(doc) && KNOWLEDGE_ID.test(doc.id) && doc.workspaceId === target.workspaceId && doc.documentCode === op.body.documentCode &&
    doc.title === op.body.title && doc.content === op.body.content &&
    (doc.status === op.desiredStatus || allowActive && doc.status === 'active' && op.desiredStatus === 'inactive'), 'IMPORT_KNOWLEDGE_CONFLICT');
}
async function preflight(client, plan, state) {
  requireThat(client && typeof client.json === 'function', 'IMPORT_CLIENT_REQUIRED');
  const target = plan.target;
  // These original read APIs also enforce original grants. No authority is inferred from package fields.
  for (const kind of ['marketing', 'trade']) if (plan.operations.some(op => op.kind === kind)) {
    await client.json('GET', `${ROUTES[kind]}${query(target)}&page=1&pageSize=1`);
  }
  if (plan.counts.uploads) {
    requireThat(typeof client.upload === 'function' && typeof client.bytes === 'function', 'IMPORT_FILE_PORT_REQUIRED');
    await client.json('GET', '/client/files?page=1&pageSize=1');
  }
  if (plan.counts.catalog) await client.json('GET', `${BASE}/industry-catalog/directory${query(target)}`);
  const docs = plan.operations.some(op => ['knowledge', 'catalog'].includes(op.kind)) ? await listKnowledge(client, target) : [];
  const byCode = new Map();
  for (const doc of docs) {
    requireThat(!byCode.has(doc.documentCode), 'IMPORT_KNOWLEDGE_CODE_DUPLICATE'); byCode.set(doc.documentCode, doc);
  }
  for (const op of plan.operations.filter(op => op.kind === 'knowledge')) {
    const doc = byCode.get(op.body.documentCode), entry = state.entries[op.operationKey];
    if (doc) knowledgeMatch(op, doc, target, entry?.createdHere === true && entry.status !== 'CONFIRMED');
  }
  // Original catalog chooses the lowest-id active checksum match, which may be a
  // current knowledge row. Check title as well, including prospective bundle rows.
  const candidates = [...docs];
  for (const op of plan.operations.filter(op => op.kind === 'knowledge' && op.desiredStatus === 'active')) {
    if (!byCode.has(op.body.documentCode)) candidates.push({ ...op.body, status: 'active' });
  }
  for (const op of plan.operations.filter(op => op.kind === 'catalog')) {
    const byName = byCode.get(op.body.documentCode);
    if (byName) requireThat(byName.title === op.body.title && byName.content === op.body.content && byName.status === 'active', 'IMPORT_CATALOG_CONFLICT');
    for (const doc of candidates.filter(d => d.status === 'active' && digest(d.content) === digest(op.body.content))) {
      requireThat(doc.title === op.body.title && doc.content === op.body.content, 'IMPORT_CATALOG_CONFLICT');
    }
    candidates.push({ ...op.body, status: 'active' });
  }
  return byCode;
}
function bodyFor(op, state) {
  if (op.kind !== 'trade' || !op.uploadKey) return op.body;
  const upload = state.entries[op.uploadKey];
  requireThat(upload?.status === 'CONFIRMED', 'IMPORT_UPLOAD_NOT_CONFIRMED');
  return { ...op.body, fileAssetId: upload.targetId };
}
async function verifyUpload(bundle, op, id, client) {
  validTargetId(op, id);
  const a = bundle.assets.find(a => a.key === op.assetKey), data = await client.bytes('/client/files/' + id);
  requireThat(plain(data) && typeof data.data === 'string', 'IMPORT_UPLOAD_VERIFY_FAILED');
  const bytes = Buffer.from(data.data, 'base64');
  requireThat(bytes.toString('base64') === data.data && bytes.length === a.size && data.size === a.size &&
    digest(bytes) === a.sha256 && data.sha256 === a.sha256 && data.mimeType === a.mimeType && data.originalName === a.originalName, 'IMPORT_UPLOAD_VERIFY_FAILED');
}
async function verify(bundle, op, id, client, plan, state, allowActive = false) {
  const target = plan.target;
  if (op.kind === 'upload') return verifyUpload(bundle, op, id, client);
  const value = await client.json('GET', readPath(op, id, target));
  requireThat(value?.id === id, 'IMPORT_RESPONSE_ID_MISMATCH');
  if (op.kind === 'knowledge') { knowledgeMatch(op, value, target, allowActive); return value; }
  if (op.kind === 'catalog') {
    const b = op.body;
    requireThat(value.industry === b.industry && value.theme === b.theme && value.format === 'text' &&
      value.inputDigest === digest(JSON.stringify([b.industry, b.theme, b.format, b.documentCode, b.title, b.content])) &&
      ['succeeded', 'all_duplicate'].includes(value.status) && value.totalRows === 1 && value.invalidRows === 0 &&
      Array.isArray(value.rows) && value.rows.length === 1, 'IMPORT_CATALOG_VERIFY_FAILED');
    const row = value.rows[0];
    requireThat(['imported', 'duplicate'].includes(row.status) && ID.test(row.id) && row.checksum === digest(b.content) &&
      KNOWLEDGE_ID.test(row.documentId) && row.revision >= 1, 'IMPORT_CATALOG_VERIFY_FAILED');
    const source = await client.json('GET', `${BASE}/industry-catalog/sources/${row.id}${query(target)}`);
    requireThat(source.rowId === row.id && source.batchId === id && source.documentId === row.documentId && source.revision === row.revision &&
      source.checksum === row.checksum && source.title === b.title && source.content === b.content && source.sourceState === 'SAVED_VERSION', 'IMPORT_CATALOG_CONTENT_CONFLICT');
    const current = await client.json('GET', `${ROUTES.knowledge}/${row.documentId}${query(target)}`);
    requireThat(current.id === row.documentId && current.workspaceId === target.workspaceId && current.status === 'active' &&
      current.title === b.title && current.content === b.content && source.documentCode === current.documentCode &&
      (row.status === 'duplicate' || current.documentCode === b.documentCode), 'IMPORT_CATALOG_CONTENT_CONFLICT');
    return value;
  }
  const body = bodyFor(op, state);
  requireThat(value.enterpriseId === target.enterpriseId && value.ownerMemberId === target.actorId && value.synthetic === target.synthetic &&
    value.revision === 1 && value.step === 1 && same(value.draft, body.draft), 'IMPORT_DRAFT_SCOPE_OR_CONTENT_CONFLICT');
  if (op.kind === 'trade') {
    requireThat(value.sourceMode === body.sourceMode, 'IMPORT_TRADE_SOURCE_CONFLICT');
    if (!op.uploadKey) requireThat(value.file === null, 'IMPORT_TRADE_FILE_CONFLICT');
    else {
      const asset = bundle.assets.find(a => 'upload:' + a.key === op.uploadKey);
      requireThat(value.file?.id === body.fileAssetId && value.file.status === 'active' && value.file.originalName === asset.originalName &&
        value.file.mimeType === asset.mimeType && value.file.size === asset.size, 'IMPORT_TRADE_FILE_CONFLICT');
      await verifyUpload(bundle, { kind: 'upload', assetKey: asset.key }, body.fileAssetId, client);
    }
  }
  return value;
}
function result(plan, state, error) {
  const counts = Object.fromEntries(CATEGORIES.map(c => [c, 0])), mappings = {}, unknown = [], pending = [];
  for (const op of plan.operations) {
    const entry = state.entries[op.operationKey];
    if (entry?.status === 'CONFIRMED') { counts[op.category]++; mappings[op.operationKey] = entry.targetId; }
    else { pending.push(op.operationKey); if (entry && ['UNKNOWN', 'INFLIGHT', 'CREATED'].includes(entry.status)) unknown.push(op.operationKey); }
  }
  const status = error || pending.length ? unknown.length ? 'UNKNOWN' : 'PARTIAL' : 'COMPLETE';
  return { packageId: plan.packageId, planHash: plan.planHash, status, counts, mappings, unknown, pending,
    ...(error ? { error } : {}), ...(unknown.length ? { message: 'Uncertain writes remain. Explicit reconcileImport mappings are required for marketing, trade and uploads; never recreate them blindly.' } : {}) };
}
function safeError(error, op) {
  return { code: typeof error?.code === 'string' && /^IMPORT_[A-Z_]{1,70}$/.test(error.code) ? error.code : 'IMPORT_PORT_FAILED',
    ...(op ? { operationKey: op.operationKey } : {}), ...(Number.isInteger(error?.status) && error.status >= 400 && error.status <= 599 ? { status: error.status } : {}) };
}
async function confirmKnowledge(bundle, op, id, client, plan, state, journal) {
  let doc = await verify(bundle, op, id, client, plan, state, true);
  if (doc.status !== op.desiredStatus) {
    const entry = state.entries[op.operationKey];
    requireThat(entry?.createdHere === true && entry.status !== 'CONFIRMED' && entry.targetId === id, 'IMPORT_EXISTING_STATUS_CONFLICT');
    // Durable CAS intent. If acknowledgement is lost, re-read before deciding;
    // never change title/body or use a source timestamp as an authority field.
    if (entry.expectedUpdatedAt) requireThat(doc.updatedAt === entry.expectedUpdatedAt, 'IMPORT_KNOWLEDGE_CAS_CONFLICT');
    requireThat(typeof doc.updatedAt === 'string' && new Date(doc.updatedAt).toISOString() === doc.updatedAt, 'IMPORT_KNOWLEDGE_CAS_INVALID');
    entry.expectedUpdatedAt = doc.updatedAt;
    await save(journal, state);
    await client.json('PATCH', `${ROUTES.knowledge}/${id}`, { enterpriseId: plan.target.enterpriseId, expectedUpdatedAt: doc.updatedAt, status: op.desiredStatus });
    doc = await verify(bundle, op, id, client, plan, state);
  }
  return doc;
}

/** No automatic write retries, even for 429. Root owns private atomic/exclusive journal IO. */
export async function executeImport(bundle, { client, target, journal, planHash, onProgress, allowProduction = false }) {
  const plan = planImport(bundle, target);
  requireThat(planHash === plan.planHash, 'IMPORT_PLAN_HASH_MISMATCH');
  requireThat(bundle.source.synthetic || plan.target.synthetic || plan.target.environment !== 'production' || allowProduction === true, 'IMPORT_PRODUCTION_CONFIRMATION_REQUIRED');
  // Freeze validated data across asynchronous port calls, including caller mutation.
  bundle = clone(bundle);
  const state = await journalState(journal, plan);
  const byCode = await preflight(client, plan, state);
  await save(journal, state);
  // A restart can leave many earlier confirmed entries. Validate ALL before any new write.
  for (const op of plan.operations.filter(op => state.entries[op.operationKey]?.status === 'CONFIRMED')) {
    try { await verify(bundle, op, state.entries[op.operationKey].targetId, client, plan, state); }
    catch (error) { return result(plan, state, safeError(error, op)); }
  }
  if (plan.operations.some(op => manual(op) && state.entries[op.operationKey]?.status === 'UNKNOWN')) return result(plan, state);
  const done = Object.fromEntries(CATEGORIES.map(c => [c, plan.operations.filter(op => op.category === c && state.entries[op.operationKey]?.status === 'CONFIRMED').length]));
  for (const op of plan.operations) {
    if (state.entries[op.operationKey]?.status === 'CONFIRMED') continue;
    try {
      let entry = state.entries[op.operationKey];
      if (op.kind === 'knowledge') {
        // A fresh full index was read before any writes. A concurrent insertion
        // after that read is refused by original workspace documentCode uniqueness;
        // the next invocation reconciles it by reading, never by overwriting.
        const existing = byCode.get(op.body.documentCode);
        if (existing) {
          knowledgeMatch(op, existing, plan.target, entry?.createdHere === true);
          requireThat(!entry?.targetId || entry.targetId === existing.id, 'IMPORT_MAPPING_CHANGED');
          entry = state.entries[op.operationKey] = { ...entry, status: 'CREATED', targetId: existing.id };
          await save(journal, state);
        } else requireThat(!entry?.targetId && !byCode.has(op.body.documentCode), 'IMPORT_KNOWLEDGE_DISAPPEARED');
      }
      if (!entry?.targetId) {
        const body = bodyFor(op, state);
        state.entries[op.operationKey] = { status: 'INFLIGHT', targetId: null, ...(op.kind === 'knowledge' ? { createdHere: true } : {}) };
        await save(journal, state); // Must finish BEFORE invoking any write port.
        let response;
        if (op.kind === 'upload') response = await client.upload(clone(bundle.assets.find(a => a.key === op.assetKey)));
        else response = await client.json('POST', ROUTES[op.kind], clone(body));
        const id = validTargetId(op, response?.id);
        entry = state.entries[op.operationKey] = { status: 'CREATED', targetId: id, ...(op.kind === 'knowledge' ? { createdHere: true } : {}) };
        uniqueMappings(state, plan);
        await save(journal, state); // Receipt precedes metadata/GET verification/CAS.
        if (op.kind === 'upload') {
          const asset = bundle.assets.find(a => a.key === op.assetKey);
          requireThat(response.checksum === asset.sha256 && response.status === 'active' && response.originalName === asset.originalName &&
            response.size === asset.size && response.mimeType === asset.mimeType, 'IMPORT_UPLOAD_VERIFY_FAILED');
        }
      }
      if (op.kind === 'knowledge') await confirmKnowledge(bundle, op, entry.targetId, client, plan, state, journal);
      else await verify(bundle, op, entry.targetId, client, plan, state);
      state.entries[op.operationKey] = { status: 'CONFIRMED', targetId: entry.targetId };
      await save(journal, state);
    } catch (error) {
      const entry = state.entries[op.operationKey];
      if (entry && entry.status !== 'CONFIRMED') {
        entry.status = 'UNKNOWN'; entry.errorCode = safeError(error).code;
        try { await save(journal, state); } catch { /* Durable INFLIGHT still fences a restart. */ }
      }
      // A failed CONFIRMED journal write must not be reported as durable success.
      if (entry?.status === 'CONFIRMED') {
        entry.status = 'UNKNOWN'; entry.errorCode = 'IMPORT_JOURNAL_WRITE_FAILED';
        try { await save(journal, state); } catch { /* Last durable receipt remains uncertain. */ }
      }
      return result(plan, state, safeError(error, op));
    }
    done[op.category]++;
    if (onProgress) {
      try { await onProgress({ category: op.category, done: done[op.category], total: plan.counts[op.category] }); }
      catch { return result(plan, state, { code: 'IMPORT_PROGRESS_FAILED' }); }
    }
  }
  return result(plan, state);
}

/** Read-only adoption of explicit unknown non-idempotent creates; never modifies business data. */
export async function reconcileImport(bundle, { client, target, journal, mappings, planHash }) {
  const plan = planImport(bundle, target);
  requireThat(planHash === plan.planHash, 'IMPORT_PLAN_HASH_MISMATCH');
  bundle = clone(bundle);
  const state = await journalState(journal, plan);
  requireThat(plain(mappings) && Object.keys(mappings).length > 0, 'IMPORT_RECONCILIATION_MAPPINGS_REQUIRED');
  const candidate = clone(state), selected = [];
  for (const [key, id] of Object.entries(mappings)) {
    const op = plan.operations.find(op => op.operationKey === key), entry = state.entries[key];
    requireThat(op && manual(op) && entry?.status === 'UNKNOWN', 'IMPORT_RECONCILIATION_NOT_UNKNOWN');
    validTargetId(op, id);
    requireThat(!entry.targetId || entry.targetId === id, 'IMPORT_RECONCILIATION_ID_CHANGED');
    candidate.entries[key] = { status: 'CONFIRMED', targetId: id }; selected.push(op);
  }
  uniqueMappings(candidate, plan);
  await preflight(client, plan, state);
  // Check all proposed IDs before recording ANY adoption. Download checks the
  // current actor's personal file scope; original GET checks record/knowledge scopes.
  for (const op of selected) await verify(bundle, op, mappings[op.operationKey], client, plan, candidate);
  for (const op of plan.operations.filter(op => state.entries[op.operationKey]?.status === 'CONFIRMED')) {
    await verify(bundle, op, state.entries[op.operationKey].targetId, client, plan, candidate);
  }
  await save(journal, candidate);
  return result(plan, candidate);
}
