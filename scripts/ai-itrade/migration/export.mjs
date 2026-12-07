import assert from 'node:assert/strict';
import { assetKey, canonical, digest, makeBundle, MAX_BYTES, RECORD_KINDS } from './format.mjs';

const ROOT = '/client/plugins/ai-itrade';
const PAGE_SIZE = 20;
const LIMIT = 10000;
const ID = /^[A-Za-z0-9_.:-]{1,128}$/;
// Account/execution metadata is not portable business content. Business contact fields stay intact.
const nonportable = new Set(['ownerMemberId', 'actorMemberId', 'authorMemberId', 'reviewerMemberId',
  'createdByMemberId', 'recordedByMemberId', 'recordedByName', 'versionActorMemberId', 'createdBy',
  'confirmedBy', 'requesterMemberId', 'requestedByCurrentMember', 'runId', 'aiRunId', 'traceId',
  'modelCode', 'providerCode', 'usage', 'cost', 'budget', 'capabilities', 'idempotencyKey']);
const secret = /^(?:__proto__|prototype|constructor|password|passwordHash|accessToken|refreshToken|cookie|authorization|jwtSecret|clientSecret|apiKey|databaseUrl|sessionId|sessions|credentials|secret|secrets)$/i;
const fail = code => { throw new Error(code); };
const identifier = value => { assert.ok(typeof value === 'string' && ID.test(value), 'EXPORT_ID_INVALID'); return value; };
const revision = value => { assert.ok(Number.isSafeInteger(value) && value >= 1, 'EXPORT_REVISION_INVALID'); return value; };
// Do not put the compared private bodies in AssertionError.actual/expected or its message.
const same = (a, b) => { assert.ok(canonical(a) === canonical(b), 'EXPORT_SOURCE_CHANGED'); };
const array = value => { assert.ok(Array.isArray(value) && value.length <= LIMIT, 'EXPORT_ARRAY_LIMIT'); return value; };

function sameMarketingTask(current, listed) {
  // Original marketing list feeds jsonb_agg timestamp-without-zone strings to new Date(),
  // whereas export.task feeds Prisma Date values to the same serializer. Only createdAt
  // has that owner-specific representation defect; do not infer the API process timezone.
  // Both complete raw readers, including their createdAt, remain independently rechecked.
  for (const value of [current.createdAt, listed.createdAt]) {
    assert.ok(typeof value === 'string' && Number.isFinite(Date.parse(value))
      && new Date(value).toISOString() === value, 'EXPORT_TIME_INVALID');
  }
  same(current, { ...listed, createdAt: current.createdAt });
}

function portable(value, depth = 0) {
  assert.ok(depth <= 40, 'EXPORT_DEPTH_LIMIT');
  if (value === null || typeof value !== 'object') {
    assert.ok(value !== undefined && (typeof value !== 'number' || Number.isFinite(value)), 'EXPORT_VALUE_INVALID');
    return value;
  }
  assert.ok(Array.isArray(value) || Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null, 'EXPORT_OBJECT_INVALID');
  if (Array.isArray(value)) return value.map(v => portable(v, depth + 1));
  const out = {};
  for (const [key, v] of Object.entries(value)) {
    assert.ok(!secret.test(key), 'EXPORT_SECRET_OR_RESERVED_KEY');
    if (!nonportable.has(key)) out[key] = portable(v, depth + 1);
  }
  return out;
}

function validateSelection(selection) {
  assert.ok(selection && typeof selection === 'object' && !Array.isArray(selection), 'EXPORT_SELECTION_INVALID');
  const keys = ['marketing', 'trade', 'knowledge', 'catalog', 'includeHistory', 'includeFiles', 'includeDecisions'];
  assert.ok(Object.keys(selection).length === keys.length && Object.keys(selection).every(k => keys.includes(k)), 'EXPORT_SELECTION_INVALID');
  for (const kind of keys.slice(0, 4)) {
    const value = selection[kind];
    if (value === 'all') continue;
    array(value).forEach(identifier);
    assert.equal(new Set(value).size, value.length, 'EXPORT_SELECTION_DUPLICATE');
  }
  for (const key of keys.slice(4)) assert.equal(typeof selection[key], 'boolean', 'EXPORT_SELECTION_INVALID');
}

function versionsComplete(values, count) {
  array(values);
  assert.ok(Number.isSafeInteger(count) && count >= 0 && count <= LIMIT && values.length === count, 'EXPORT_HISTORY_INCOMPLETE');
  const revisions = new Set(values.map(v => revision(v.revision)));
  assert.equal(revisions.size, count, 'EXPORT_HISTORY_INCOMPLETE');
  for (let i = 1; i <= count; i++) assert.ok(revisions.has(i), 'EXPORT_HISTORY_INCOMPLETE');
}

function leadChangesComplete(changes, currentRevision) {
  // Original lead creation has no change row. Each subsequent update appends its
  // new revision (2..current), and the original detail reader returns at most 100.
  const expected = revision(currentRevision) - 1;
  assert.ok(expected <= 100 && Array.isArray(changes) && changes.length === expected, 'EXPORT_HISTORY_INCOMPLETE');
  const revisions = new Set(changes.map(change => revision(change.revision)));
  assert.equal(revisions.size, expected, 'EXPORT_HISTORY_INCOMPLETE');
  for (let i = 2; i <= currentRevision; i++) assert.ok(revisions.has(i), 'EXPORT_HISTORY_INCOMPLETE');
}

function checkedBundle(value) {
  try { return makeBundle(value); }
  catch { fail('EXPORT_FORMAT_INVALID'); }
}

/** Only original GET readers are used. Any failed read or unstable source rejects the whole result. */
export async function exportBusiness(options) {
  try { return await readBusiness(options); }
  catch (error) {
    // Node assertion diagnostics can otherwise embed private filenames/DTO values in errors.
    if (error?.code === 'ERR_ASSERTION') fail(/^EXPORT_[A-Z_]+/.exec(error.message)?.[0] ?? 'EXPORT_INVALID');
    throw error; // The injected client contract supplies safe status/code errors.
  }
}

async function readBusiness({ client, context, selection, sourceSha, onProgress }) {
  assert.ok(context?.enterprise?.rights?.view === true && context.enterprise.rights.export === true, 'EXPORT_RIGHTS_REQUIRED');
  assert.ok(client && typeof client.json === 'function' && typeof client.bytes === 'function', 'EXPORT_CLIENT_INVALID');
  validateSelection(selection);
  // Freeze caller-owned inputs across awaits, including the server-supplied classification.
  context = structuredClone(context);
  selection = structuredClone(selection);
  const source = { projectId: 'ai-itrade', enterpriseId: identifier(context.enterprise.id),
    workspaceId: identifier(context.enterprise.workspaceId), actorId: identifier(context.actorId),
    synthetic: context.enterprise.synthetic, apiOrigin: context.apiOrigin, sourceSha };
  const records = Object.fromEntries(RECORD_KINDS.map(k => [k, []]));
  const assets = [], assetMap = new Map(), reads = new Map();
  const completeness = { counts: Object.fromEntries(RECORD_KINDS.map(k => [k, 0])), archivalOnly: [], notes: [
    'Account identity metadata, execution Run/Trace references, capabilities and ledgers are excluded; business bodies and contact fields are preserved.',
    'History is an archive of original readable saved DTOs, never a restored or refreshed AI execution.',
    'Revision 1 denotes a saved immutable object where its original reader has no revision field; original timestamps and DTO remain in snapshot.',
  ] };
  // Validate source identity/origin/SHA before the first API call using the frozen format owner.
  checkedBundle({ source, records, assets, completeness });
  let totalRecords = 0, readBytes = 0, assetBytes = 0;
  const notify = (category, done, total) => onProgress?.({ category, done, total });
  const note = text => { if (!completeness.notes.includes(text)) completeness.notes.push(text); };
  const archival = kind => { if (!completeness.archivalOnly.includes(kind)) completeness.archivalOnly.push(kind); };
  if (!selection.includeHistory) note('Saved histories were excluded by selection.includeHistory=false.');
  if (!selection.includeFiles) note('File bytes were excluded by selection.includeFiles=false; file-backed trade drafts are archival only.');
  if (!selection.includeDecisions) note('Saved analysis decisions were excluded by selection.includeDecisions=false.');

  function scope(value, depth = 0) {
    assert.ok(depth <= 40, 'EXPORT_DEPTH_LIMIT');
    if (!value || typeof value !== 'object') return;
    for (const [key, v] of Object.entries(value)) {
      if (key === 'enterpriseId') assert.equal(v, source.enterpriseId, 'EXPORT_MIXED_ENTERPRISE');
      if (key === 'workspaceId') assert.equal(v, source.workspaceId, 'EXPORT_MIXED_WORKSPACE');
      if (key === 'projectId') assert.equal(v, source.projectId, 'EXPORT_MIXED_PROJECT');
      if (key === 'synthetic') assert.equal(v, source.synthetic, 'EXPORT_MIXED_CLASSIFICATION');
      if (key === 'enterprise' && v && typeof v === 'object' && 'id' in v) assert.equal(v.id, source.enterpriseId, 'EXPORT_MIXED_ENTERPRISE');
      scope(v, depth + 1);
    }
  }
  function path(route, query = {}) {
    assert.ok(route.startsWith('/') && !route.includes('?') && !route.includes('#'), 'EXPORT_ROUTE_INVALID');
    return `${ROOT}${route}?${new URLSearchParams({ enterpriseId: source.enterpriseId, ...query })}`;
  }
  // Export envelopes contain a freshly generated timestamp, not a content revision.
  function stable(value, exportEnvelope) {
    if (!exportEnvelope) return value;
    const copy = { ...value }; delete copy.exportedAt; return copy;
  }
  async function get(route, query, exportEnvelope = false) {
    const url = path(route, query);
    const value = await client.json('GET', url);
    scope(value);
    // Validate even fields omitted from portable content, without logging their values.
    portable(value);
    const signature = digest(stable(value, exportEnvelope));
    if (reads.has(url)) assert.equal(signature, reads.get(url).signature, 'EXPORT_SOURCE_CHANGED');
    else {
      readBytes += Buffer.byteLength(canonical(value));
      assert.ok(reads.size < 50000 && readBytes <= MAX_BYTES, 'EXPORT_READ_LIMIT');
      reads.set(url, { signature, exportEnvelope });
    }
    return structuredClone(stable(value, exportEnvelope));
  }
  async function pages(route, query = {}, key = row => row.id) {
    const rows = [], seen = new Set();
    let expectedTotal;
    for (let page = 1; page <= LIMIT / PAGE_SIZE + 1; page++) {
      const result = await get(route, { ...query, page, pageSize: PAGE_SIZE });
      assert.ok(result && Number.isSafeInteger(result.total) && result.total >= 0 && result.total <= LIMIT,
        'EXPORT_PAGINATION_LIMIT');
      assert.ok(result.page === page && result.pageSize === PAGE_SIZE && Array.isArray(result.items), 'EXPORT_PAGINATION_INVALID');
      if (expectedTotal === undefined) expectedTotal = result.total;
      assert.equal(result.total, expectedTotal, 'EXPORT_SOURCE_CHANGED');
      assert.equal(result.items.length, Math.min(PAGE_SIZE, Math.max(0, expectedTotal - rows.length)), 'EXPORT_PAGINATION_INCOMPLETE');
      for (const row of result.items) {
        const id = String(key(row)); identifier(id);
        assert.ok(!seen.has(id), 'EXPORT_PAGINATION_DUPLICATE');
        seen.add(id); rows.push(row);
      }
      if (rows.length === expectedTotal) return rows;
    }
    fail('EXPORT_PAGINATION_LIMIT');
  }
  async function chosen(kind, route, query) {
    if (Array.isArray(selection[kind]) && selection[kind].length === 0) return [];
    const rows = await pages(route, query);
    const wanted = selection[kind];
    if (wanted === 'all') return rows;
    const ids = new Set(rows.map(row => row.id));
    assert.ok(wanted.every(id => ids.has(id)), 'EXPORT_SELECTION_UNAVAILABLE');
    return rows.filter(row => wanted.includes(row.id));
  }
  function add(kind, row) {
    assert.ok(++totalRecords <= LIMIT, 'EXPORT_RECORD_LIMIT');
    records[kind].push(row);
  }
  function common(value, sourceId = value.id, sourceRevision = value.revision ?? value.sourceRevision ?? 1) {
    return { sourceId: identifier(sourceId), sourceRevision: revision(sourceRevision), createdAt: value.createdAt,
      updatedAt: value.updatedAt ?? value.createdAt, snapshot: portable(value) };
  }
  function archive(kind, id, head, data, title, fileKey = null) {
    archival(kind);
    let sourceNote = Object.hasOwn(head, 'status')
      ? `Original reader status: ${head.status === null ? 'null' : head.status}; saved snapshot only, without refresh or a target execution.`
      : 'Original readable saved snapshot only, without refresh or a target execution.';
    if (kind === 'lead') sourceNote += ' Changes are original update revisions 2 through current; the original reader provides no immutable revision-1 snapshot, and none is reconstructed.';
    const snapshot = { sourceId: identifier(id), sourceNote, data: portable(data) };
    add('archives', { ...common(head, `${kind}:${digest(id).slice(0, 40)}`), snapshot,
      kind, title, content: canonical(snapshot), fileKey });
  }
  async function file(route, role, expected) {
    const value = await client.bytes(path(route));
    assert.ok(value && typeof value.data === 'string' && value.data.length <= 24 * 1024 * 1024, 'EXPORT_FILE_INVALID');
    assert.ok(Number.isSafeInteger(value.size) && value.size > 0 && value.size <= (role === 'trade-original' ? 5 : 16) * 1024 * 1024, 'EXPORT_FILE_SIZE');
    const bytes = Buffer.from(value.data, 'base64');
    assert.equal(bytes.toString('base64'), value.data, 'EXPORT_BASE64_INVALID');
    assert.equal(bytes.length, value.size, 'EXPORT_FILE_SIZE');
    assert.equal(digest(bytes), value.sha256, 'EXPORT_FILE_CHECKSUM');
    // Reject unsafe basenames rather than silently changing the supplied original name.
    assert.ok(typeof value.originalName === 'string' && value.originalName.length > 0 && !['.', '..'].includes(value.originalName) && !/[\\/]/.test(value.originalName)
      && !Array.from(value.originalName).some(c => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127), 'EXPORT_FILENAME_INVALID');
    if (role === 'archive') assert.equal(value.mimeType, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'EXPORT_FILE_TYPE');
    if (expected) for (const k of ['originalName', 'mimeType', 'size']) assert.equal(value[k], expected[k], 'EXPORT_FILE_CHANGED');
    const item = { key: assetKey(value), role, originalName: value.originalName, mimeType: value.mimeType,
      size: value.size, sha256: value.sha256, data: value.data };
    const existing = assetMap.get(item.key);
    if (existing) {
      for (const k of ['data', 'sha256', 'size', 'mimeType', 'originalName']) same(existing[k], item[k]);
      // One key has one asset; original trade attachments must retain the restorable role.
      if (role === 'trade-original') existing.role = role;
    } else {
      assetBytes += item.size;
      assert.ok(assets.length < 5000 && assetBytes <= MAX_BYTES, 'EXPORT_ASSET_LIMIT');
      assetMap.set(item.key, item); assets.push(item);
    }
    return item.key;
  }
  const enc = id => encodeURIComponent(identifier(id));
  function matchId(value, id) { assert.equal(value?.id, id, 'EXPORT_RECORD_MISMATCH'); }
  async function rawVersions(route, count) {
    const values = array(await get(route)); versionsComplete(values, count); return values;
  }

  const marketing = await chosen('marketing', '/marketing-tasks');
  for (const [i, listed] of marketing.entries()) {
    const route = `/marketing-tasks/${enc(listed.id)}`;
    const exported = await get(`${route}/export`, undefined, true);
    assert.equal(exported.format, 'ai-itrade-marketing-task/v1', 'EXPORT_MARKETING_FORMAT');
    const current = exported.task; matchId(current, listed.id); sameMarketingTask(current, listed);
    if (current.createdAt !== listed.createdAt) note('Marketing createdAt comes from the original export.task reader; the original list uses a reader-specific timestamp-without-time-zone representation. Both full original reader values, including creation time, are independently rechecked; no timezone conversion is guessed.');
    add('marketing', { ...common(current), draft: portable(current.draft), originalStep: current.step });
    if (selection.includeHistory) {
      const versions = await rawVersions(`${route}/versions`, current.revision);
      archive('marketing-versions', current.id, current, { recordId: current.id, versions }, current.draft.product);
      await marketingHistory(current, route);
    }
    notify('marketing', i + 1, marketing.length);
  }

  async function marketingHistory(current, route) {
    const plans = await pages(`${route}/plans`, {}, row => row.planId);
    for (const summary of plans) {
      const detail = await get(`${route}/plans/${enc(summary.planId)}`);
      same(detail.plan, summary);
      versionsComplete(detail.versions, summary.resultRevision);
      assert.equal(summary.recordId, current.id, 'EXPORT_RECORD_MISMATCH');
      const exports = [];
      for (const v of detail.versions) {
        const exported = await get(`${route}/plans/${enc(summary.planId)}/versions/${v.revision}/export`, undefined, true);
        assert.equal(exported.format, 'ai-itrade-marketing-plan/v1', 'EXPORT_MARKETING_FORMAT');
        same(exported.plan, detail.plan); same(exported.version, v); exports.push(exported);
      }
      archive('marketing-plan', summary.planId, { ...summary, sourceRevision: summary.sourceRevision }, { ...detail, exports }, current.draft.product);
    }
    const generations = await pages(`/marketing-generation/${enc(current.id)}`);
    const generationDetails = new Map();
    for (const summary of generations) {
      const generationRoute = `/marketing-generation/${enc(current.id)}/requests/${enc(summary.id)}`;
      const detail = await get(generationRoute); same(detail.generation, summary);
      assert.equal(summary.recordId, current.id, 'EXPORT_RECORD_MISMATCH');
      versionsComplete(detail.versions, summary.resultRevision);
      const exports = [];
      for (const v of detail.versions) {
        const exported = await get(`${generationRoute}/versions/${v.revision}/export`, undefined, true);
        assert.equal(exported.format, 'ai-itrade-marketing-result/v1', 'EXPORT_MARKETING_FORMAT');
        same(exported.generation, detail.generation); same(exported.version, v);
        assert.equal(exported.source?.revision, summary.sourceRevision, 'EXPORT_REVISION_INVALID');
        if (detail.planBinding) same(exported.planBinding, detail.planBinding);
        exports.push(exported);
      }
      generationDetails.set(summary.id, detail);
      archive('marketing-result', summary.id, summary, { ...detail, exports }, current.draft.product);
    }
    // The plan-generation reader reuses the same result owner but carries its saved plan binding.
    const bound = await pages(`${route}/plan-generations`);
    for (const summary of bound) {
      const detail = await get(`${route}/plan-generations/${enc(summary.id)}`);
      same(detail.generation, Object.fromEntries(Object.entries(summary).filter(([k]) => k !== 'planBinding')));
      same(detail.planBinding, summary.planBinding);
      same(detail, generationDetails.get(summary.id));
      versionsComplete(detail.versions, summary.resultRevision);
      archive('marketing-plan-result', summary.id, summary, detail, current.draft.product);
    }
  }

  if (selection.includeHistory && marketing.length) {
    const selectedIds = new Set(marketing.map(row => row.id));
    const campaigns = await pages('/campaigns');
    for (const summary of campaigns.filter(row => selectedIds.has(row.taskId))) {
      const route = `/campaigns/${enc(summary.id)}`, detail = await get(route); same(detail.campaign, summary);
      const versions = await pages(`${route}/versions`, {}, row => row.revision); versionsComplete(versions, summary.revision);
      archive('campaign', summary.id, summary, { ...detail, versions }, summary.heading);
    }
    note('Campaign archives reflect the original client reader, which exposes readable campaign drafts only.');
    const leads = await pages('/leads');
    for (const summary of leads.filter(row => selectedIds.has(row.sourceRecordId))) {
      const detail = await get(`/leads/${enc(summary.id)}`); same(detail.lead, summary);
      leadChangesComplete(detail.changes, summary.revision);
      note('Lead change history contains original update revisions 2 through the current revision; the original owner provides no immutable revision-1 snapshot, so no initial snapshot is reconstructed.');
      archive('lead', summary.id, summary, detail, summary.contactName);
    }
  }

  const trades = await chosen('trade', '/trade-documents');
  for (const [i, listed] of trades.entries()) {
    const route = `/trade-documents/${enc(listed.id)}`, current = await get(route); matchId(current, listed.id); same(current, listed);
    const title = current.file?.originalName?.length <= 160 ? current.file.originalName : '贸易文档';
    if (current.sourceMode === 'file' && !selection.includeFiles) archive('trade-file-draft', current.id, current, current, title);
    else {
      const fileKey = current.sourceMode === 'file' ? await file(`${route}/file`, 'trade-original', current.file ?? fail('EXPORT_FILE_UNAVAILABLE')) : null;
      add('trade', { ...common(current), sourceMode: current.sourceMode, fileKey, draft: portable(current.draft), originalStep: current.step });
    }
    if (selection.includeHistory) {
      const versions = await rawVersions(`${route}/versions`, current.revision);
      archive('trade-versions', current.id, current, { recordId: current.id, versions }, title);
      for (const type of ['recognitions', 'analyses', 'reports']) {
        const history = await pages(`${route}/${type}`);
        for (const summary of history) {
          assert.equal(summary.recordId, current.id, 'EXPORT_RECORD_MISMATCH');
          const detailRoute = `${route}/${type}/${enc(summary.id)}`, detail = await get(detailRoute);
          let data = detail, fileKey = null;
          if (type === 'analyses') {
            same(detail.analysis, summary);
            const reviews = await pages(`${detailRoute}/reviews`, {}, row => row.revision);
            versionsComplete(reviews, summary.reviewRevision);
            for (const v of reviews) same(await get(`${detailRoute}/reviews/${v.revision}`), v);
            data = { ...detail, reviews };
          } else if (type === 'recognitions') same(detail.recognition, summary);
          else {
            const { snapshot, ...head } = detail; same(head, summary);
            assert.ok(snapshot && typeof snapshot === 'object', 'EXPORT_REPORT_INVALID');
            if (selection.includeFiles) fileKey = await file(`${detailRoute}/word`, 'archive');
          }
          archive(`trade-${type}`, summary.id, summary, data, summary.title ?? title, fileKey);
        }
      }
    }
    notify('trade', i + 1, trades.length);
  }

  const knowledge = await chosen('knowledge', '/enterprise-knowledge/documents', { status: 'all' });
  for (const [i, listed] of knowledge.entries()) {
    const route = `/enterprise-knowledge/documents/${enc(listed.id)}`, current = await get(route); matchId(current, listed.id); same(current, listed);
    const versions = await pages(`${route}/versions`, {}, row => row.revision);
    assert.ok(versions.length > 0, 'EXPORT_HISTORY_INCOMPLETE');
    const latest = versions.reduce((a, b) => a.revision > b.revision ? a : b); versionsComplete(versions, latest.revision);
    for (const v of versions) assert.equal(v.documentId, current.id, 'EXPORT_RECORD_MISMATCH');
    for (const key of ['title', 'content', 'status', 'sourceFilename', 'sourceChecksum']) same(latest[key], current[key]);
    add('knowledge', { ...common(current, current.id, latest.revision), documentCode: current.documentCode,
      title: current.title, content: current.content, status: current.status });
    if (selection.includeHistory) {
      for (const v of versions) same(await get(`${route}/versions/${v.revision}`), v);
      archive('knowledge-versions', current.id, { ...current, revision: latest.revision }, { documentId: current.id, versions }, current.title);
    }
    notify('knowledge', i + 1, knowledge.length);
  }

  const batches = await chosen('catalog', '/industry-catalog/batches');
  for (const [i, listed] of batches.entries()) {
    const batch = await get(`/industry-catalog/batches/${enc(listed.id)}`); matchId(batch, listed.id);
    const { rows, ...head } = batch; delete head.idempotentReplay; same(head, listed);
    array(rows); assert.equal(rows.length, batch.totalRows, 'EXPORT_HISTORY_INCOMPLETE');
    assert.equal(new Set(rows.map(row => row.id)).size, rows.length, 'EXPORT_HISTORY_INCOMPLETE');
    assert.equal(new Set(rows.map(row => row.rowNumber)).size, rows.length, 'EXPORT_HISTORY_INCOMPLETE');
    for (const [status, key] of [['imported', 'importedRows'], ['duplicate', 'duplicateRows'], ['invalid', 'invalidRows']]) {
      assert.equal(rows.filter(row => row.status === status).length, batch[key], 'EXPORT_CATALOG_COUNT');
    }
    for (const row of rows) {
      if (row.status === 'invalid') {
        assert.ok(row.documentId === null && row.revision === null && row.checksum === null, 'EXPORT_CATALOG_INVALID');
        continue; // The failed row and its error status are retained in the batch archive below.
      }
      assert.ok(['imported', 'duplicate'].includes(row.status), 'EXPORT_CATALOG_INVALID');
      const saved = await get(`/industry-catalog/sources/${enc(row.id)}`);
      for (const [key, expected] of Object.entries({ rowId: row.id, batchId: batch.id, documentId: row.documentId, revision: row.revision, checksum: row.checksum })) same(saved[key], expected);
      assert.equal(saved.sourceState, 'SAVED_VERSION', 'EXPORT_CATALOG_INVALID');
      assert.equal(digest(saved.content), saved.checksum, 'EXPORT_CATALOG_CHECKSUM');
      add('catalog', { ...common({ ...saved, createdAt: saved.savedAt }, row.id, saved.revision), batchId: batch.id,
        industry: batch.industry, theme: batch.theme, documentCode: saved.documentCode, title: saved.title, content: saved.content, checksum: saved.checksum });
    }
    // Always retain invalid/duplicate statuses; they cannot be represented as restored live documents.
    archive('catalog-batch', batch.id, batch, batch, '行业资料入库批次');
    notify('catalog', i + 1, batches.length);
  }

  if (selection.includeDecisions) {
    const decisions = await pages('/analysis-decisions');
    for (const [i, summary] of decisions.entries()) {
      const route = `/analysis-decisions/${enc(summary.id)}`, detail = await get(route); same(detail.question, summary);
      const fileKey = selection.includeFiles && ['succeeded', 'empty'].includes(summary.status) ? await file(`${route}/word`, 'archive') : null;
      archive('analysis-decision', summary.id, summary, detail, summary.title, fileKey);
      notify('decisions', i + 1, decisions.length);
    }
  }

  // No retries or refreshes: changed collections, exact revisions, DTO bodies or authorization fail closed.
  let checked = 0;
  for (const [url, saved] of reads) {
    const value = await client.json('GET', url); scope(value); portable(value);
    assert.equal(digest(stable(value, saved.exportEnvelope)), saved.signature, 'EXPORT_SOURCE_CHANGED');
    notify('recheck', ++checked, reads.size);
  }
  for (const k of RECORD_KINDS) completeness.counts[k] = records[k].length;
  // The public result is guaranteed to satisfy the single frozen portable-format owner.
  const bundle = checkedBundle({ source, records, assets, completeness });
  return { source: bundle.source, records: bundle.records, assets: bundle.assets, completeness: bundle.completeness };
}
