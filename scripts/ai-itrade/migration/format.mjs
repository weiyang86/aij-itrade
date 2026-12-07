import assert from 'node:assert/strict';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';

export const FORMAT = 'ai-itrade-business-migration/v1';
export const MAX_BYTES = 128 * 1024 * 1024;
export const RECORD_KINDS = ['marketing', 'trade', 'knowledge', 'catalog', 'archives'];
const MAGIC = Buffer.from('AITRADE-MIGRATION-V1\n');
const forbidden = /^(?:__proto__|prototype|constructor|password|passwordHash|accessToken|refreshToken|cookie|authorization|jwtSecret|clientSecret|apiKey|databaseUrl)$/i;
const idPattern = /^[A-Za-z0-9_.:-]{1,128}$/;
const hashPattern = /^[a-f0-9]{64}$/;

export function canonical(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  return '{' + Object.keys(value).sort().map(k => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
}
export const digest = value => createHash('sha256').update(typeof value === 'string' || Buffer.isBuffer(value) ? value : canonical(value)).digest('hex');
export const assetKey = asset => digest([asset.sha256, asset.originalName, asset.mimeType]);

function object(value, keys, required = keys) {
  assert.ok(value && typeof value === 'object' && !Array.isArray(value), 'MIGRATION_OBJECT_INVALID');
  assert.ok(Object.keys(value).every(k => keys.includes(k)), 'MIGRATION_EXTRA_FIELD');
  assert.ok(required.every(k => Object.hasOwn(value, k)), 'MIGRATION_FIELD_MISSING');
}
function text(value, max, nonblank = true) {
  assert.ok(typeof value === 'string' && value.length <= max && (!nonblank || value.trim()) && !value.includes('\0'), 'MIGRATION_TEXT_INVALID');
  assert.equal(Buffer.from(value).toString(), value, 'MIGRATION_UTF8_INVALID');
}
function id(value) { assert.ok(typeof value === 'string' && idPattern.test(value), 'MIGRATION_ID_INVALID'); }
function date(value) { text(value, 40); assert.ok(/^\d{4}-\d\d-\d\dT/.test(value) && Number.isFinite(Date.parse(value)), 'MIGRATION_DATE_INVALID'); }
function integer(value, max = 2147483646) { assert.ok(Number.isSafeInteger(value) && value >= 1 && value <= max, 'MIGRATION_INTEGER_INVALID'); }
function unique(items, key) { assert.equal(new Set(items.map(key)).size, items.length, 'MIGRATION_DUPLICATE'); }
function walk(value, depth = 0) {
  assert.ok(depth <= 40, 'MIGRATION_DEPTH_LIMIT');
  if (!value || typeof value !== 'object') return;
  assert.ok(Array.isArray(value) || Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null, 'MIGRATION_OBJECT_PROTOTYPE');
  for (const [key, child] of Object.entries(value)) {
    assert.ok(!forbidden.test(key), 'MIGRATION_SECRET_OR_RESERVED_KEY');
    assert.notEqual(child, undefined, 'MIGRATION_UNDEFINED');
    if (typeof child === 'number') assert.ok(Number.isFinite(child), 'MIGRATION_NUMBER_INVALID');
    walk(child, depth + 1);
  }
}

function marketing(row, source) {
  const draft = row.draft;
  object(draft, ['enterpriseId', 'product', 'markets', 'countries', 'languages', 'goal', 'outputMode', 'brief'], ['enterpriseId', 'product', 'markets', 'countries', 'languages', 'goal']);
  assert.equal(draft.enterpriseId, source.enterpriseId, 'MIGRATION_SOURCE_SCOPE_MISMATCH');
  text(draft.product, 70); text(draft.goal, 100);
  const choices = {
    markets: ['东南亚', '中东', '欧洲', '拉丁美洲', '北美', '非洲'],
    countries: ['印度尼西亚', '越南', '泰国', '阿联酋', '沙特阿拉伯', '德国', '巴西', '新加坡', '墨西哥'],
    languages: ['中文', '英语', '印尼语', '泰语', '越南语', '阿拉伯语', '西班牙语', '葡萄牙语'],
  };
  for (const [key, options] of Object.entries(choices)) {
    assert.ok(Array.isArray(draft[key]) && draft[key].length && draft[key].length <= options.length && draft[key].every(v => options.includes(v)), 'MIGRATION_MARKETING_SELECTION');
    unique(draft[key], v => v);
  }
  assert.ok(['获取潜在客户询盘', '推广产品与品牌', '收集展会报名', '获取经销合作线索'].includes(draft.goal), 'MIGRATION_MARKETING_GOAL');
  if (draft.outputMode !== undefined) assert.ok(['content', 'landing-page'].includes(draft.outputMode), 'MIGRATION_OUTPUT_MODE');
  if (draft.brief !== undefined) {
    const b = draft.brief;
    object(b, ['version', 'audience', 'sellingPoints', 'channels', 'conversation']);
    assert.equal(b.version, 'marketing-brief/v1'); text(b.audience, 240, false); text(b.sellingPoints, 600, false);
    assert.ok(Array.isArray(b.channels) && b.channels.length <= 4 && b.channels.every(x => ['wechat', 'x', 'youtube', 'bilibili'].includes(x)), 'MIGRATION_CHANNELS');
    unique(b.channels, x => x);
    assert.ok(Array.isArray(b.conversation) && b.conversation.length <= 4, 'MIGRATION_CONVERSATION');
    for (const a of b.conversation) { object(a, ['field', 'text']); assert.ok(['audience', 'sellingPoints', 'channels', 'outputMode'].includes(a.field)); text(a.text, 600); }
    unique(b.conversation, x => x.field);
  }
}
function trade(row, assetKeys) {
  assert.ok(['text', 'file'].includes(row.sourceMode), 'MIGRATION_SOURCE_MODE');
  if (row.sourceMode === 'file') assert.ok(assetKeys.has(row.fileKey), 'MIGRATION_FILE_MISSING');
  else assert.equal(row.fileKey, null, 'MIGRATION_TEXT_FILE_MISMATCH');
  object(row.draft, ['documentType', 'text', 'fields']);
  assert.ok(['contract', 'invoice', 'packing-list', 'customs', 'other'].includes(row.draft.documentType));
  text(row.draft.text, 100000, row.sourceMode === 'text');
  assert.ok(Array.isArray(row.draft.fields) && row.draft.fields.length <= 50, 'MIGRATION_TRADE_FIELDS');
  for (const f of row.draft.fields) { object(f, ['id', 'label', 'value', 'provenance']); id(f.id); text(f.label, 80); text(f.value, 4000); assert.equal(f.provenance, 'manual'); }
  unique(row.draft.fields, x => x.id);
}

/** Portable content contract; all identities and execution ledgers remain target-owned. */
export function validateBundle(bundle) {
  walk(bundle);
  object(bundle, ['format', 'packageId', 'createdAt', 'classification', 'source', 'records', 'assets', 'completeness']);
  assert.equal(bundle.format, FORMAT, 'MIGRATION_FORMAT_VERSION'); date(bundle.createdAt);
  assert.ok(hashPattern.test(bundle.packageId), 'MIGRATION_PACKAGE_ID');
  object(bundle.source, ['projectId', 'enterpriseId', 'workspaceId', 'actorId', 'synthetic', 'apiOrigin', 'sourceSha']);
  assert.equal(bundle.source.projectId, 'ai-itrade');
  for (const k of ['enterpriseId', 'workspaceId', 'actorId']) id(bundle.source[k]);
  assert.equal(typeof bundle.source.synthetic, 'boolean');
  assert.equal(bundle.classification, bundle.source.synthetic ? 'synthetic' : 'business', 'MIGRATION_CLASSIFICATION');
  const origin = new URL(bundle.source.apiOrigin);
  assert.ok(origin.origin === bundle.source.apiOrigin && !origin.username && !origin.password && (origin.protocol === 'https:' || origin.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname)), 'MIGRATION_SOURCE_URL');
  assert.match(bundle.source.sourceSha, /^[a-f0-9]{40}$/);
  object(bundle.records, RECORD_KINDS);
  assert.ok(Array.isArray(bundle.assets) && bundle.assets.length <= 5000, 'MIGRATION_ASSET_LIMIT');
  unique(bundle.assets, x => x.key);
  for (const a of bundle.assets) {
    object(a, ['key', 'role', 'originalName', 'mimeType', 'size', 'sha256', 'data']);
    assert.ok(hashPattern.test(a.key) && hashPattern.test(a.sha256), 'MIGRATION_FILE_DIGEST');
    assert.ok(['trade-original', 'archive'].includes(a.role)); text(a.originalName, 250);
    assert.ok(!/[\\/]/.test(a.originalName) && !Array.from(a.originalName).some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127), 'MIGRATION_FILENAME');
    text(a.mimeType, 150); integer(a.size, a.role === 'trade-original' ? 5 * 1024 * 1024 : 16 * 1024 * 1024);
    assert.ok(typeof a.data === 'string' && a.data.length <= 24 * 1024 * 1024, 'MIGRATION_FILE_SIZE');
    const bytes = Buffer.from(a.data, 'base64');
    assert.equal(bytes.toString('base64'), a.data, 'MIGRATION_BASE64');
    assert.equal(bytes.length, a.size, 'MIGRATION_FILE_SIZE'); assert.equal(digest(bytes), a.sha256, 'MIGRATION_FILE_CHECKSUM');
    assert.equal(assetKey(a), a.key, 'MIGRATION_ASSET_KEY');
    if (a.role === 'trade-original') assert.ok(['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'text/plain'].includes(a.mimeType), 'MIGRATION_FILE_TYPE');
  }
  const keys = new Set(bundle.assets.filter(a => a.role === 'trade-original').map(a => a.key));
  let total = 0;
  for (const kind of RECORD_KINDS) {
    const list = bundle.records[kind]; assert.ok(Array.isArray(list), 'MIGRATION_RECORDS'); total += list.length;
    unique(list, x => x.sourceId);
    for (const row of list) {
      const common = ['sourceId', 'sourceRevision', 'createdAt', 'updatedAt', 'snapshot'];
      const extra = { marketing: ['draft', 'originalStep'], trade: ['draft', 'sourceMode', 'fileKey', 'originalStep'], knowledge: ['documentCode', 'title', 'content', 'status'], catalog: ['batchId', 'industry', 'theme', 'documentCode', 'title', 'content', 'checksum'], archives: ['kind', 'title', 'content', 'fileKey'] }[kind];
      object(row, [...common, ...extra]); id(row.sourceId); integer(row.sourceRevision); date(row.createdAt); date(row.updatedAt);
      assert.ok(row.snapshot && typeof row.snapshot === 'object' && !Array.isArray(row.snapshot), 'MIGRATION_ARCHIVE_SNAPSHOT');
      assert.ok(Buffer.byteLength(canonical(row.snapshot)) <= 8 * 1024 * 1024, 'MIGRATION_ARCHIVE_LIMIT');
      if (kind === 'marketing') { integer(row.originalStep, 4); marketing(row, bundle.source); }
      if (kind === 'trade') { integer(row.originalStep, 5); trade(row, keys); }
      if (['knowledge', 'catalog'].includes(kind)) {
        assert.match(row.documentCode, /^[a-z0-9][a-z0-9._-]{1,79}$/); text(row.title, 160); text(row.content, 50000);
        assert.ok(Buffer.byteLength(row.content) <= 64 * 1024, 'MIGRATION_KNOWLEDGE_SIZE');
      }
      if (kind === 'knowledge') assert.ok(['active', 'inactive'].includes(row.status));
      if (kind === 'catalog') {
        id(row.batchId); assert.ok(['sample-industry-1', 'sample-industry-2', 'sample-industry-3'].includes(row.industry));
        assert.ok(['compliance', 'overseas-market', 'trade-operations'].includes(row.theme));
        assert.ok([row.documentCode, row.title, row.content].every(v => v.length <= 2000), 'MIGRATION_CATALOG_LIMIT');
        assert.equal(row.checksum, digest(row.content));
      }
      if (kind === 'archives') {
        id(row.kind); text(row.title, 160); text(row.content, 2 * 1024 * 1024, false);
        assert.ok(row.fileKey === null || bundle.assets.some(a => a.key === row.fileKey), 'MIGRATION_ARCHIVE_FILE');
      }
    }
  }
  assert.ok(total <= 10000, 'MIGRATION_RECORD_LIMIT');
  object(bundle.completeness, ['counts', 'archivalOnly', 'notes']); object(bundle.completeness.counts, RECORD_KINDS);
  for (const k of RECORD_KINDS) assert.equal(bundle.completeness.counts[k], bundle.records[k].length, 'MIGRATION_COUNT_MISMATCH');
  for (const k of ['archivalOnly', 'notes']) { assert.ok(Array.isArray(bundle.completeness[k]) && bundle.completeness[k].length <= 100); for (const s of bundle.completeness[k]) text(s, 1000); }
  assert.equal(bundle.packageId, packageFingerprint(bundle), 'MIGRATION_MANIFEST_CHECKSUM');
  assert.ok(Buffer.byteLength(canonical(bundle)) <= MAX_BYTES, 'MIGRATION_PACKAGE_LIMIT');
  return bundle;
}

/** Stable content identity excludes export time; source/records/asset names are all bound. */
export function packageFingerprint(bundle) {
  return digest({ format: bundle.format, classification: bundle.classification, source: bundle.source,
    records: bundle.records, assets: bundle.assets, completeness: bundle.completeness });
}
export function makeBundle({ source, records, assets, completeness, createdAt = new Date().toISOString() }) {
  const bundle = { format: FORMAT, packageId: '', createdAt, classification: source.synthetic ? 'synthetic' : 'business', source, records, assets, completeness };
  bundle.packageId = packageFingerprint(bundle); return validateBundle(bundle);
}
export function sealBundle(bundle, key = randomBytes(32)) {
  validateBundle(bundle); assert.ok(Buffer.isBuffer(key) && key.length === 32, 'MIGRATION_KEY_INVALID');
  const nonce = randomBytes(12), cipher = createCipheriv('aes-256-gcm', key, nonce); cipher.setAAD(MAGIC);
  const ciphertext = Buffer.concat([cipher.update(gzipSync(Buffer.from(canonical(bundle)))), cipher.final()]);
  return { bytes: Buffer.concat([MAGIC, nonce, cipher.getAuthTag(), ciphertext]), key };
}
export function openBundle(bytes, key) {
  assert.ok(Buffer.isBuffer(bytes) && bytes.length >= MAGIC.length + 29 && bytes.length <= MAX_BYTES, 'MIGRATION_ENVELOPE_LIMIT');
  assert.ok(Buffer.isBuffer(key) && key.length === 32, 'MIGRATION_KEY_INVALID'); assert.ok(bytes.subarray(0, MAGIC.length).equals(MAGIC), 'MIGRATION_ENVELOPE_VERSION');
  const start = MAGIC.length, decipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(start, start + 12));
  decipher.setAAD(MAGIC); decipher.setAuthTag(bytes.subarray(start + 12, start + 28));
  const compressed = Buffer.concat([decipher.update(bytes.subarray(start + 28)), decipher.final()]);
  return validateBundle(JSON.parse(gunzipSync(compressed, { maxOutputLength: MAX_BYTES }).toString('utf8')));
}
