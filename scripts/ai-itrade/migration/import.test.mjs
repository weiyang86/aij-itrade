import test from 'node:test';
import assert from 'node:assert/strict';
import { makeBundle, digest, assetKey, packageFingerprint, canonical } from './format.mjs';
import { planImport, executeImport, reconcileImport } from './import.mjs';

const BASE = '/client/plugins/ai-itrade';
const ROOTS = { marketing: `${BASE}/marketing-tasks`, trade: `${BASE}/trade-documents`,
  knowledge: `${BASE}/enterprise-knowledge/documents`, catalog: `${BASE}/industry-catalog/batches` };
const NOW = '2026-12-07T00:00:00.000Z';
const copy = v => structuredClone(v);
const target = () => ({ actorId: 'target-actor', enterprise: { id: 'target-enterprise', workspaceId: 'target-workspace', synthetic: true,
  rights: { view: true, operate: true, export: false } }, apiOrigin: 'https://target.example.invalid', environment: 'test' });
function common(sourceId) { return { sourceId, sourceRevision: 2, createdAt: NOW, updatedAt: NOW, snapshot: { source_ref: 'source-only', history: ['原历史结果'] } }; }
function asset(bytes, role = 'trade-original', originalName = '原文.txt', mimeType = 'text/plain') {
  const a = { key: '', role, originalName, mimeType, size: bytes.length, sha256: digest(bytes), data: bytes.toString('base64') };
  a.key = assetKey(a); return a;
}
function fixture(edit = () => {}) {
  const source = { projectId: 'ai-itrade', enterpriseId: 'source-enterprise', workspaceId: 'source-workspace', actorId: 'source-actor',
    synthetic: true, apiOrigin: 'http://127.0.0.1:4776', sourceSha: 'a'.repeat(40) };
  const file = asset(Buffer.from('贸易原文件：金额与条款。'));
  const word = asset(Buffer.from('opaque archived word bytes'), 'archive', '历史报告.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
  const records = {
    marketing: [{ ...common('marketing-1'), originalStep: 4, draft: { enterpriseId: source.enterpriseId, product: '测试产品',
      markets: ['东南亚'], countries: ['越南'], languages: ['英语'], goal: '获取潜在客户询盘', outputMode: 'content',
      brief: { version: 'marketing-brief/v1', audience: '分销商', sellingPoints: '交付', channels: ['x'], conversation: [{ field: 'audience', text: '分销商' }] } } }],
    trade: [{ ...common('trade-1'), sourceMode: 'file', fileKey: file.key, originalStep: 5,
      draft: { documentType: 'contract', text: '当前人工文档', fields: [{ id: 'price', label: '价格', value: '100 USD', provenance: 'manual' }] } }],
    knowledge: [{ ...common('knowledge-1'), documentCode: 'source-code', title: '知识标题', content: '知识正文：完整内容。', status: 'active' }],
    catalog: [{ ...common('catalog-1'), batchId: 'old-batch', industry: 'sample-industry-1', theme: 'compliance', documentCode: 'catalog-code',
      title: '知识标题', content: '知识正文：完整内容。', checksum: digest('知识正文：完整内容。') }],
    archives: [{ ...common('report-1'), kind: 'decision-report', title: '旧决策报告', content: '历史结论，不能执行。', fileKey: word.key }],
  };
  const value = { source, records, assets: [file, word] }; edit(value);
  return makeBundle({ ...value, createdAt: NOW, completeness: { counts: Object.fromEntries(Object.entries(records).map(([k, v]) => [k, v.length])),
    archivalOnly: ['Word attachments remain in the encrypted package.'], notes: [] } });
}
function only(kind, edit = () => {}) { return fixture(b => { for (const k of Object.keys(b.records)) if (k !== kind) b.records[k] = []; edit(b); }); }
function journal() {
  let state = null;
  return { writes: [], fail: null, async read() { return copy(state); }, async write(s) {
    if (this.fail?.(s, this.writes.length)) throw new Error('journal unavailable');
    state = copy(s); this.writes.push(copy(s));
  }, peek() { return copy(state); }, replace(s) { state = copy(s); } };
}
function port(t = target()) {
  let serial = 0;
  const db = { marketing: new Map(), trade: new Map(), knowledge: new Map(), catalog: new Map(), files: new Map(), sources: new Map(), keys: new Map() };
  const next = kind => kind === 'knowledge' ? 'c' + String(++serial).padStart(24, '0') : `00000000-0000-4000-8000-${String(++serial).padStart(12, '0')}`;
  const p = { db, calls: [], denied: null, afterWrite: null, beforeWrite: null,
    async json(method, path, body) {
      this.calls.push({ method, path, ...(body === undefined ? {} : { body: copy(body) }) });
      if (this.denied?.(method, path)) throw Object.assign(new Error('permission denied secret body'), { status: 403 });
      const u = new URL(path, 'https://port.invalid'), route = u.pathname;
      if (method === 'GET' && route === '/client/files') return { items: [...db.files.values()].map(f => f.dto), total: db.files.size, page: 1, pageSize: 1 };
      if (method === 'GET' && route === `${BASE}/industry-catalog/directory`) return { sampleOnly: true };
      if (method === 'GET' && route.startsWith(`${BASE}/industry-catalog/sources/`)) {
        const value = db.sources.get(route.split('/').at(-1)); assert.ok(value, 'saved catalog source missing'); return copy(value);
      }
      const kind = Object.keys(ROOTS).find(k => route === ROOTS[k] || route.startsWith(ROOTS[k] + '/'));
      assert.ok(kind, 'unexpected API ' + method + ' ' + path);
      if (method === 'GET' && route === ROOTS[kind]) {
        const page = Number(u.searchParams.get('page')), pageSize = Number(u.searchParams.get('pageSize'));
        const items = [...db[kind].values()]; return { items: copy(items.slice((page - 1) * pageSize, page * pageSize)), total: items.length, page, pageSize };
      }
      if (method === 'GET') { const value = db[kind].get(route.split('/').at(-1)); assert.ok(value, 'target missing'); return copy(value); }
      if (this.beforeWrite) await this.beforeWrite({ method, kind, body });
      let response;
      if (method === 'PATCH') {
        assert.equal(kind, 'knowledge');
        const value = db.knowledge.get(route.split('/').at(-1)); assert.ok(value);
        assert.equal(body.expectedUpdatedAt, value.updatedAt);
        assert.deepEqual(Object.keys(body).sort(), ['enterpriseId', 'expectedUpdatedAt', 'status']);
        value.status = body.status; value.updatedAt = '2026-12-07T00:00:00.001Z'; response = value;
      } else if (kind === 'marketing' || kind === 'trade') {
        const id = next(kind);
        response = { id, enterpriseId: t.enterprise.id, ownerMemberId: t.actorId, synthetic: t.enterprise.synthetic,
          revision: 1, step: body.step, draft: copy(body.draft), createdAt: '2026-12-08T00:00:00.000Z', updatedAt: '2026-12-08T00:00:00.000Z',
          ...(kind === 'trade' ? { sourceMode: body.sourceMode, file: body.fileAssetId ? copy(db.files.get(body.fileAssetId).dto) : null } : {}) };
        db[kind].set(id, response);
      } else if (kind === 'knowledge') {
        if ([...db.knowledge.values()].some(d => d.documentCode === body.documentCode)) throw Object.assign(new Error('code exists'), { status: 409 });
        const id = next(kind);
        response = { id, workspaceId: t.enterprise.workspaceId, documentCode: body.documentCode, title: body.title.trim(), content: body.content.trim(), status: 'active', createdAt: NOW, updatedAt: NOW };
        db.knowledge.set(id, response);
      } else {
        const prior = db.keys.get(body.idempotencyKey);
        if (prior) { assert.equal(prior.input, canonical(body)); response = { ...db.catalog.get(prior.id), idempotentReplay: true }; }
        else {
          const existing = [...db.knowledge.values()].filter(d => d.status === 'active' && digest(d.content) === digest(body.content)).sort((a, b) => a.id.localeCompare(b.id))[0];
          const doc = existing || { id: next('knowledge'), workspaceId: t.enterprise.workspaceId, documentCode: body.documentCode,
            title: body.title, content: body.content, status: 'active', createdAt: NOW, updatedAt: NOW };
          db.knowledge.set(doc.id, doc);
          const id = next('catalog'), rowId = next('row');
          const row = { id: rowId, rowNumber: 1, status: existing ? 'duplicate' : 'imported', documentId: doc.id, revision: 1, checksum: digest(body.content) };
          response = { id, industry: body.industry, theme: body.theme, format: 'text', inputDigest: digest(JSON.stringify([body.industry, body.theme, body.format, body.documentCode, body.title, body.content])),
            status: existing ? 'all_duplicate' : 'succeeded', totalRows: 1, invalidRows: 0, rows: [row], idempotentReplay: false };
          db.catalog.set(id, response); db.keys.set(body.idempotencyKey, { id, input: canonical(body) });
          db.sources.set(rowId, { rowId, batchId: id, documentId: doc.id, documentCode: doc.documentCode, title: doc.title, content: doc.content, revision: 1,
            checksum: row.checksum, sourceState: 'SAVED_VERSION' });
        }
      }
      if (this.afterWrite) await this.afterWrite({ method, kind, body, response });
      return copy(response);
    },
    async upload(a) {
      this.calls.push({ method: 'UPLOAD', path: '/client/files' });
      if (this.beforeWrite) await this.beforeWrite({ method: 'UPLOAD', kind: 'upload', body: a });
      const id = next('file'), dto = { id, originalName: a.originalName, mimeType: a.mimeType, size: a.size, checksum: a.sha256, status: 'active', createdAt: NOW };
      db.files.set(id, { dto, asset: copy(a) });
      if (this.afterWrite) await this.afterWrite({ method: 'UPLOAD', kind: 'upload', response: dto });
      return copy(dto);
    },
    async bytes(path) {
      this.calls.push({ method: 'BYTES', path });
      const f = db.files.get(path.split('/').at(-1)); assert.ok(f);
      return { data: f.asset.data, size: f.asset.size, sha256: f.asset.sha256, mimeType: f.asset.mimeType, originalName: f.asset.originalName };
    },
  };
  return p;
}
function writes(p) { return p.calls.filter(c => ['POST', 'PATCH', 'UPLOAD'].includes(c.method)); }
async function execute(b, p, j, t = target(), extras = {}) { return executeImport(b, { client: p, target: t, journal: j, planHash: planImport(b, t).planHash, ...extras }); }
function seedKnowledge(p, op, patch = {}) {
  const d = { id: 'c' + String(p.db.knowledge.size + 100).padStart(24, '0'), workspaceId: target().enterprise.workspaceId,
    ...copy(op.body), status: op.desiredStatus || 'active', createdAt: NOW, updatedAt: NOW, ...patch };
  delete d.enterpriseId; p.db.knowledge.set(d.id, d); return d;
}

test('dry plan is deterministic, serializable and remaps only target authority fields', () => {
  const b = fixture(), original = copy(b), t = target(), p = port(t);
  const a = planImport(b, t), c = planImport(copy(b), copy(t));
  assert.deepEqual(a, c); assert.deepEqual(JSON.parse(JSON.stringify(a)), a); assert.deepEqual(b, original); assert.equal(writes(p).length, 0);
  for (const op of a.operations.filter(op => ['marketing', 'trade'].includes(op.kind))) {
    assert.equal(op.body.enterpriseId, t.enterprise.id); assert.equal(op.body.step, 1);
    assert.ok(!Object.hasOwn(op.body, 'ownerMemberId')); assert.ok(!Object.hasOwn(op.body, 'createdAt'));
  }
  assert.equal(a.counts.archives, 5); assert.equal(a.counts.uploads, 1);
});

test('tampering and every late owner-specific preflight failure produce zero writes', async () => {
  const variants = [
    b => { b.records.archives[0].content = 'tampered'; },
    b => { b.records.trade[0].draft.fields[0].id = 'invalid.field'; b.packageId = packageFingerprint(b); },
    b => { b.records.knowledge[0].content += ' '; b.packageId = packageFingerprint(b); },
    b => { b.records.catalog[0].content = 'bad\u0001control'; b.records.catalog[0].checksum = digest(b.records.catalog[0].content); b.packageId = packageFingerprint(b); },
    b => { b.records.marketing[0].draft.product = ' 产品 '; b.packageId = packageFingerprint(b); },
    b => { b.records.trade[0].draft.fields[0].label = ' 价格 '; b.packageId = packageFingerprint(b); },
  ];
  for (const modify of variants) {
    const b = fixture(), p = port(), j = journal(); modify(b);
    await assert.rejects(executeImport(b, { client: p, target: target(), journal: j, planHash: 'anything' }));
    assert.equal(p.calls.length, 0); assert.equal(j.writes.length, 0);
  }
});

test('all upload signatures and filenames are checked before the first business write', async () => {
  for (const bad of [asset(Buffer.from('not a PDF'), 'trade-original', 'bad.pdf', 'application/pdf'),
    asset(Buffer.from('text'), 'trade-original', 'x'.repeat(161) + '.txt'), asset(Buffer.from('text'), 'trade-original', 'trailing.txt.')]) {
    const b = fixture(v => { v.assets[0] = bad; v.records.trade[0].fileKey = bad.key; }), p = port(), j = journal();
    await assert.rejects(executeImport(b, { client: p, target: target(), journal: j, planHash: 'anything' }), /IMPORT_UPLOAD/);
    assert.equal(p.calls.length, 0);
  }
  const validSignatures = [
    asset(Buffer.from('%PDF-1.4\n%%EOF'), 'trade-original', 'a.pdf', 'application/pdf'),
    asset(Buffer.from([255, 216, 255, 255, 217]), 'trade-original', 'a.jpg', 'image/jpeg'),
    asset(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), Buffer.from('IEND'), Buffer.alloc(8)]), 'trade-original', 'a.png', 'image/png'),
  ];
  const webp = Buffer.alloc(20); webp.write('RIFF'); webp.writeUInt32LE(12, 4); webp.write('WEBP', 8);
  validSignatures.push(asset(webp, 'trade-original', 'a.webp', 'image/webp'));
  for (const a of validSignatures) assert.ok(planImport(fixture(b => { b.assets[0] = a; b.records.trade[0].fileKey = a.key; }), target()));
});

test('synthetic source always requires a synthetic target and real production requires explicit opt-in', async () => {
  const b = fixture(), t = target(); t.enterprise.synthetic = false;
  for (const environment of ['test', 'preview', 'production']) {
    t.environment = environment;
    await assert.rejects(executeImport(b, { client: port(t), target: t, journal: journal(), planHash: 'x', allowProduction: true }), /SYNTHETIC/);
  }
  const real = only('knowledge', b => { b.source.synthetic = false; }); t.environment = 'production';
  const p = port(t), j = journal();
  await assert.rejects(execute(real, p, j, t), /PRODUCTION/); assert.equal(p.calls.length, 0);
  assert.equal((await execute(real, p, j, t, { allowProduction: true })).status, 'COMPLETE');
});

test('read-only context and original grant denial fail before any write', async () => {
  for (const key of ['view', 'operate']) {
    const t = target(); t.enterprise.rights[key] = false;
    await assert.rejects(executeImport(fixture(), { target: t, client: port(), journal: journal(), planHash: 'x' }), /ACCESS/);
  }
  const p = port(), j = journal(); p.denied = (method, path) => method === 'GET' && path.startsWith(ROOTS.knowledge);
  await assert.rejects(execute(fixture(), p, j), /permission denied/); assert.equal(writes(p).length, 0); assert.equal(j.writes.length, 0);
});

test('success preserves draft/file/title/body fidelity, archives, original scope and STEP1', async () => {
  const b = fixture(), p = port(), j = journal(), events = [];
  const r = await execute(b, p, j, target(), { onProgress: e => events.push(e) });
  assert.equal(r.status, 'COMPLETE'); assert.deepEqual(r.counts, { uploads: 1, marketing: 1, trade: 1, knowledge: 1, catalog: 1, archives: 5 });
  assert.equal(r.unknown.length, 0); assert.equal(r.pending.length, 0);
  const m = p.db.marketing.get(r.mappings['marketing:marketing-1']), trade = p.db.trade.get(r.mappings['trade:trade-1']);
  assert.equal(m.draft.enterpriseId, target().enterprise.id); assert.equal(m.step, 1); assert.equal(trade.step, 1);
  assert.equal(m.ownerMemberId, target().actorId); assert.equal(trade.ownerMemberId, target().actorId); assert.notEqual(m.createdAt, NOW);
  assert.deepEqual(trade.draft, b.records.trade[0].draft);
  assert.equal(trade.file.id, r.mappings['upload:' + b.assets[0].key]); assert.notEqual(trade.file.id, b.records.trade[0].snapshot.fileAssetId);
  const k = p.db.knowledge.get(r.mappings['knowledge:knowledge-1']);
  assert.equal(k.title, b.records.knowledge[0].title); assert.equal(k.content, b.records.knowledge[0].content);
  const catalog = [...p.db.catalog.values()][0]; assert.equal(catalog.rows[0].status, 'duplicate'); assert.equal(catalog.rows[0].documentId, k.id);
  assert.equal(p.db.files.size, 1); assert.equal([...p.db.files.values()][0].dto.originalName, '原文.txt');
  assert.ok([...p.db.knowledge.values()].some(d => d.content.includes('历史报告.docx') === false && d.content.includes('Historical migration archive')));
  for (const e of events) assert.deepEqual(Object.keys(e).sort(), ['category', 'done', 'total']);
  assert.ok(writes(p).every(c => c.path === '/client/files' || Object.values(ROOTS).includes(c.path)));
  assert.ok(!p.calls.some(c => /generate|refresh|publish|campaign|billing|roles|users|workspaces|questions|query/.test(c.path)));
  for (const call of writes(p)) if (call.body) {
    for (const k of ['ownerMemberId', 'workspaceId', 'sourceId', 'source_key', 'source_ref', 'createdAt', 'updatedAt']) assert.ok(!Object.hasOwn(call.body, k));
  }
});

test('same journal repeats re-read all confirmed entries and create zero duplicates', async () => {
  const b = fixture(), p = port(), j = journal();
  const first = await execute(b, p, j), count = writes(p).length, calls = p.calls.length;
  const second = await execute(b, p, j);
  assert.equal(second.status, 'COMPLETE'); assert.deepEqual(second.mappings, first.mappings); assert.equal(writes(p).length, count);
  assert.ok(p.calls.length > calls + 8); assert.ok(p.calls.slice(calls).some(c => c.method === 'BYTES'));
});

test('changed package, plan, actor, enterprise, workspace, synthetic flag, origin or environment cannot reuse a journal', async () => {
  const b = only('knowledge'), p = port(), j = journal(); await execute(b, p, j); const count = writes(p).length;
  for (const modify of [t => { t.actorId = 'different'; }, t => { t.enterprise.id = 'different'; }, t => { t.enterprise.workspaceId = 'different'; },
    t => { t.apiOrigin = 'https://other.example.invalid'; }, t => { t.environment = 'preview'; }]) {
    const t = target(); modify(t); await assert.rejects(execute(b, p, j, t), /BINDING/);
  }
  const other = only('knowledge', b => { b.records.knowledge[0].content = '另一个包'; });
  await assert.rejects(execute(other, p, j), /BINDING/);
  await assert.rejects(executeImport(b, { client: p, target: target(), journal: j, planHash: 'f'.repeat(64) }), /PLAN_HASH/);
  const real = only('knowledge', b => { b.source.synthetic = false; }), realJournal = journal(); await execute(real, p, realJournal);
  const t = target(); t.enterprise.synthetic = false; await assert.rejects(execute(real, p, realJournal, t), /BINDING/);
  assert.equal(writes(p).length, count + 2);
});

test('knowledge code/body/status and prospective catalog checksum/title conflicts refuse without writes', async () => {
  for (const patch of [{ content: 'different' }, { title: 'different' }, { status: 'inactive' }]) {
    const b = only('knowledge'), p = port(), j = journal(), op = planImport(b, target()).operations.find(o => o.category === 'knowledge');
    seedKnowledge(p, op, patch); await assert.rejects(execute(b, p, j), /KNOWLEDGE_CONFLICT/); assert.equal(writes(p).length, 0);
  }
  const b = fixture(v => { v.records.catalog[0].title = '冲突标题'; }), p = port();
  await assert.rejects(execute(b, p, journal()), /CATALOG_CONFLICT/); assert.equal(writes(p).length, 0);
  const c = only('catalog'), q = port();
  seedKnowledge(q, { body: { documentCode: 'existing-code', title: '不同标题', content: c.records.catalog[0].content }, desiredStatus: 'active' });
  await assert.rejects(execute(c, q, journal()), /CATALOG_CONFLICT/); assert.equal(writes(q).length, 0);
});

test('exact existing stable-code content is adopted without an overwrite; inactive restore uses original CAS', async () => {
  const b = only('knowledge'), p = port(), j = journal(), op = planImport(b, target()).operations.find(o => o.category === 'knowledge');
  const existing = seedKnowledge(p, op); const r = await execute(b, p, j);
  assert.equal(r.status, 'COMPLETE'); assert.equal(r.mappings[op.operationKey], existing.id);
  assert.equal(p.calls.filter(c => c.method === 'POST' && c.body?.documentCode === op.body.documentCode).length, 0);
  const inactive = only('knowledge', v => { v.records.knowledge[0].status = 'inactive'; }), q = port(), z = journal();
  const done = await execute(inactive, q, z); assert.equal(done.status, 'COMPLETE');
  assert.equal(q.db.knowledge.get(done.mappings['knowledge:knowledge-1']).status, 'inactive');
  const patch = q.calls.find(c => c.method === 'PATCH'); assert.deepEqual(patch.body, { enterpriseId: target().enterprise.id, expectedUpdatedAt: NOW, status: 'inactive' });
  const count = writes(q).length; assert.equal((await execute(inactive, q, z)).status, 'COMPLETE'); assert.equal(writes(q).length, count);
  const conflict = port(); seedKnowledge(conflict, planImport(inactive, target()).operations[0], { status: 'active' });
  await assert.rejects(execute(inactive, conflict, journal()), /KNOWLEDGE_CONFLICT/); assert.equal(writes(conflict).length, 0);
});

test('large historical DTO/text is split within original character/UTF8 limits and every fragment is recoverable', async () => {
  const text = '😀证据\n'.repeat(22000), b = only('archives', v => { v.records.archives[0].content = text; v.records.archives[0].snapshot = { nested: text }; });
  const plan = planImport(b, target()); assert.ok(plan.counts.archives > 10);
  for (const op of plan.operations) { assert.ok(op.body.content.length <= 50000); assert.ok(Buffer.byteLength(op.body.content) <= 64 * 1024); assert.equal(Buffer.from(op.body.content).toString(), op.body.content); }
  const fragments = plan.operations.map(op => op.body.content.split('---BEGIN SOURCE JSON FRAGMENT---\n')[1].split('\n---END SOURCE JSON FRAGMENT---')[0]);
  const restored = JSON.parse(fragments.join('')); assert.equal(restored.content, text); assert.equal(restored.snapshot.nested, text); assert.equal(restored.createdAt, NOW);
  const p = port(); assert.equal((await execute(b, p, journal())).status, 'COMPLETE'); assert.equal(p.db.files.size, 0);
});

test('marketing/trade commit before lost acknowledgement becomes UNKNOWN and never blindly recreates', async () => {
  for (const kind of ['marketing', 'trade']) {
    const b = only(kind, v => { if (kind === 'trade') { v.records.trade[0].sourceMode = 'text'; v.records.trade[0].fileKey = null; } }), p = port(), j = journal();
    p.afterWrite = ({ kind: actual }) => { if (actual === kind) throw new Error('timeout includes private response'); };
    const first = await execute(b, p, j); assert.equal(first.status, 'UNKNOWN'); assert.match(first.message, /reconcileImport/); assert.equal(p.db[kind].size, 1);
    const count = writes(p).length; p.afterWrite = null;
    const retry = await execute(b, p, j); assert.equal(retry.status, 'UNKNOWN'); assert.equal(writes(p).length, count);
    assert.ok(!JSON.stringify(first).includes('private response'));
    const id = [...p.db[kind].keys()][0], key = `${kind}:${kind}-1`;
    const reconciled = await reconcileImport(b, { client: p, target: target(), journal: j, planHash: planImport(b, target()).planHash, mappings: { [key]: id } });
    assert.equal(reconciled.mappings[key], id); assert.equal(writes(p).length, count);
    assert.equal((await execute(b, p, j)).status, 'COMPLETE'); assert.equal(p.db[kind].size, 1);
  }
});

test('unknown file upload is fenced and explicit bytes-checked adoption permits new trade association', async () => {
  const b = only('trade'), p = port(), j = journal();
  p.afterWrite = ({ kind }) => { if (kind === 'upload') throw new Error('timeout'); };
  const r = await execute(b, p, j); assert.equal(r.status, 'UNKNOWN'); assert.equal(p.db.trade.size, 0); assert.equal(p.db.files.size, 1);
  p.afterWrite = null; assert.equal((await execute(b, p, j)).status, 'UNKNOWN'); assert.equal(p.db.files.size, 1);
  const id = [...p.db.files.keys()][0], key = 'upload:' + b.assets[0].key, f = p.db.files.get(id); f.asset.sha256 = 'f'.repeat(64);
  await assert.rejects(reconcileImport(b, { client: p, target: target(), journal: j, planHash: planImport(b, target()).planHash, mappings: { [key]: id } }), /UPLOAD_VERIFY/);
  f.asset.sha256 = b.assets[0].sha256;
  await reconcileImport(b, { client: p, target: target(), journal: j, planHash: planImport(b, target()).planHash, mappings: { [key]: id } });
  const done = await execute(b, p, j); assert.equal(done.status, 'COMPLETE'); assert.equal(p.db.files.size, 1); assert.equal([...p.db.trade.values()][0].file.id, id);
});

test('upload metadata verification failure retains the acknowledged target file id for reconciliation', async () => {
  const b = only('trade'), p = port(), j = journal(), upload = p.upload.bind(p);
  p.upload = async a => ({ ...await upload(a), checksum: 'f'.repeat(64) });
  const r = await execute(b, p, j); assert.equal(r.status, 'UNKNOWN');
  const key = 'upload:' + b.assets[0].key, id = [...p.db.files.keys()][0];
  assert.equal(j.peek().entries[key].targetId, id);
  await reconcileImport(b, { client: p, target: target(), journal: j, planHash: planImport(b, target()).planHash, mappings: { [key]: id } });
  assert.equal((await execute(b, p, j)).status, 'COMPLETE'); assert.equal(p.db.files.size, 1);
});

test('reconciliation rejects scope/content mismatch, arbitrary ids, changed receipts and confirmed mapping swaps', async () => {
  const b = only('marketing'), p = port(), j = journal(), planHash = planImport(b, target()).planHash;
  p.afterWrite = () => { throw new Error('timeout'); }; await execute(b, p, j); p.afterWrite = null;
  const key = 'marketing:marketing-1', id = [...p.db.marketing.keys()][0], record = p.db.marketing.get(id), original = copy(record);
  for (const patch of [{ enterpriseId: 'wrong' }, { ownerMemberId: 'wrong' }, { synthetic: false }, { step: 4 }, { revision: 2 }, { draft: {} }]) {
    Object.assign(record, patch); await assert.rejects(reconcileImport(b, { client: p, target: target(), journal: j, planHash, mappings: { [key]: id } }), /CONFLICT/);
    Object.assign(record, copy(original)); assert.equal(j.peek().entries[key].status, 'UNKNOWN');
  }
  await assert.rejects(reconcileImport(b, { client: p, target: target(), journal: j, planHash, mappings: { [key]: '../unsafe' } }), /ID_INVALID/);
  await reconcileImport(b, { client: p, target: target(), journal: j, planHash, mappings: { [key]: id } });
  await assert.rejects(reconcileImport(b, { client: p, target: target(), journal: j, planHash, mappings: { [key]: id } }), /NOT_UNKNOWN/);
  assert.equal(writes(p).length, 1);
});

test('intent is durable before request and lost journal receipt remains UNKNOWN on process restart', async () => {
  const b = only('marketing'), p = port(), j = journal();
  p.beforeWrite = () => { assert.equal(j.peek().entries['marketing:marketing-1'].status, 'INFLIGHT'); };
  let failed = false;
  j.fail = s => { if (!failed && s.entries['marketing:marketing-1']?.status === 'CREATED') { failed = true; return true; } return false; };
  const r = await execute(b, p, j); assert.equal(r.status, 'UNKNOWN'); assert.equal(p.db.marketing.size, 1);
  assert.equal((await execute(b, p, j)).status, 'UNKNOWN'); assert.equal(p.db.marketing.size, 1);
  const q = port(), z = journal(); z.fail = s => s.entries['marketing:marketing-1']?.status === 'INFLIGHT';
  assert.equal((await execute(b, q, z)).status, 'UNKNOWN'); assert.equal(writes(q).length, 0);
});

test('confirmed journal write failure never reports durable success and CREATED restart needs reconciliation', async () => {
  const b = only('marketing'), p = port(), j = journal();
  j.fail = s => s.entries['marketing:marketing-1']?.status === 'CONFIRMED';
  const first = await execute(b, p, j); assert.equal(first.status, 'UNKNOWN'); assert.equal(first.counts.marketing, 0);
  const count = writes(p).length; j.fail = null;
  assert.equal((await execute(b, p, j)).status, 'UNKNOWN'); assert.equal(writes(p).length, count);
  const state = j.peek(); state.entries['marketing:marketing-1'].status = 'CREATED'; j.replace(state);
  assert.equal((await execute(b, p, j)).status, 'UNKNOWN'); assert.equal(writes(p).length, count);
});

test('knowledge lost acknowledgement reconciles by stable code, including lost inactive CAS receipt', async () => {
  for (const stage of ['POST', 'PATCH']) {
    const b = only('knowledge', v => { v.records.knowledge[0].status = 'inactive'; }), p = port(), j = journal(); let once = false;
    p.afterWrite = ({ method, kind }) => { if (!once && kind === 'knowledge' && method === stage) { once = true; throw new Error('timeout'); } };
    assert.equal((await execute(b, p, j)).status, 'UNKNOWN');
    const r = await execute(b, p, j); assert.equal(r.status, 'COMPLETE'); assert.equal(p.db.knowledge.get(r.mappings['knowledge:knowledge-1']).status, 'inactive');
    assert.equal(p.calls.filter(c => c.method === 'POST' && c.body?.documentCode === planImport(b, target()).operations[0].body.documentCode).length, 1);
  }
});

test('catalog lost acknowledgement safely replays original idempotency key and verifies saved title/body', async () => {
  const b = only('catalog'), p = port(), j = journal(); let once = false;
  p.afterWrite = ({ kind }) => { if (!once && kind === 'catalog') { once = true; throw new Error('timeout'); } };
  assert.equal((await execute(b, p, j)).status, 'UNKNOWN');
  assert.equal((await execute(b, p, j)).status, 'COMPLETE'); assert.equal(p.db.catalog.size, 1);
  const calls = p.calls.filter(c => c.method === 'POST' && c.path === ROOTS.catalog); assert.equal(calls.length, 2); assert.deepEqual(calls[0].body, calls[1].body);
  const source = [...p.db.sources.values()][0]; source.title = 'wrong saved title'; const before = writes(p).length;
  const r = await execute(b, p, j); assert.equal(r.status, 'PARTIAL'); assert.equal(r.error.code, 'IMPORT_CATALOG_CONTENT_CONFLICT'); assert.equal(writes(p).length, before);
});

test('confirmed draft mutation blocks all subsequent writes and 429 stops without automatic retry', async () => {
  const b = only('marketing'), p = port(), j = journal();
  const r = await execute(b, p, j); p.db.marketing.get(r.mappings['marketing:marketing-1']).draft.product = 'edited';
  const count = writes(p).length; assert.equal((await execute(b, p, j)).error.code, 'IMPORT_DRAFT_SCOPE_OR_CONTENT_CONFLICT'); assert.equal(writes(p).length, count);
  const q = port(), z = journal(); q.beforeWrite = () => { throw Object.assign(new Error('rate limited'), { status: 429 }); };
  const limited = await execute(b, q, z); assert.equal(limited.status, 'UNKNOWN'); assert.equal(limited.error.status, 429); assert.equal(writes(q).length, 1);
  assert.equal((await execute(b, q, z)).status, 'UNKNOWN'); assert.equal(writes(q).length, 1);
});

test('journal malformed keys/duplicate mappings are refused; progress failure is explicit without secret logs', async () => {
  const b = only('marketing'), p = port(), j = journal(); await execute(b, p, j);
  const state = j.peek(); state.entries['unplanned-op'] = { status: 'CONFIRMED', targetId: 'a' }; j.replace(state);
  await assert.rejects(execute(b, p, j), /JOURNAL_INVALID/);
  const q = port(), z = journal(); const r = await execute(b, q, z, target(), { onProgress() { throw new Error('private body'); } });
  assert.equal(r.status, 'PARTIAL'); assert.equal(r.error.code, 'IMPORT_PROGRESS_FAILED'); assert.ok(!JSON.stringify(r).includes('private body'));
  assert.equal((await execute(b, q, z)).status, 'COMPLETE'); assert.equal(q.db.marketing.size, 1);
});

test('partial completion exposes confirmed counts, fences the later unknown and prevents duplicate adoption', async () => {
  const b = only('marketing', v => { v.records.marketing.push({ ...copy(v.records.marketing[0]), sourceId: 'marketing-2' }); }), p = port(), j = journal();
  let creates = 0;
  p.afterWrite = ({ kind }) => { if (kind === 'marketing' && ++creates === 2) throw new Error('second commit lost'); };
  const first = await execute(b, p, j); assert.equal(first.status, 'UNKNOWN'); assert.equal(first.counts.marketing, 1);
  assert.ok(first.mappings['marketing:marketing-1']); assert.deepEqual(first.unknown, ['marketing:marketing-2']);
  p.afterWrite = null; const count = writes(p).length;
  assert.equal((await execute(b, p, j)).status, 'UNKNOWN'); assert.equal(writes(p).length, count);
  const planHash = planImport(b, target()).planHash;
  await assert.rejects(reconcileImport(b, { client: p, target: target(), journal: j, planHash,
    mappings: { 'marketing:marketing-2': first.mappings['marketing:marketing-1'] } }), /MAPPING_ALREADY_USED/);
  const secondId = [...p.db.marketing.keys()][1];
  await reconcileImport(b, { client: p, target: target(), journal: j, planHash, mappings: { 'marketing:marketing-2': secondId } });
  assert.equal((await execute(b, p, j)).status, 'COMPLETE'); assert.equal(p.db.marketing.size, 2);
});

test('an acknowledged target id cannot be replaced when verification was interrupted', async () => {
  const b = only('marketing'), p = port(), j = journal(), json = p.json.bind(p); let fail = true;
  p.json = async (method, path, body) => {
    if (fail && method === 'GET' && path.startsWith(ROOTS.marketing + '/')) { fail = false; throw new Error('read interrupted'); }
    return json(method, path, body);
  };
  assert.equal((await execute(b, p, j)).status, 'UNKNOWN');
  const key = 'marketing:marketing-1', id = [...p.db.marketing.keys()][0]; assert.equal(j.peek().entries[key].targetId, id);
  const alternate = '00000000-0000-4000-8000-999999999999'; p.db.marketing.set(alternate, { ...copy(p.db.marketing.get(id)), id: alternate });
  await assert.rejects(reconcileImport(b, { client: p, target: target(), journal: j, planHash: planImport(b, target()).planHash, mappings: { [key]: alternate } }), /ID_CHANGED/);
  await reconcileImport(b, { client: p, target: target(), journal: j, planHash: planImport(b, target()).planHash, mappings: { [key]: id } });
  assert.equal((await execute(b, p, j)).status, 'COMPLETE');
});

test('a durable INFLIGHT record simulates process death and blocks every automatic resend', async () => {
  const b = only('marketing'), p = port(), j = journal(), plan = planImport(b, target());
  j.replace({ version: 'ai-itrade-import-journal/v1', binding: { packageId: plan.packageId, target: plan.target, planHash: plan.planHash },
    entries: { 'marketing:marketing-1': { status: 'INFLIGHT', targetId: null } } });
  const r = await execute(b, p, j); assert.equal(r.status, 'UNKNOWN'); assert.equal(writes(p).length, 0);
  assert.equal(j.peek().entries['marketing:marketing-1'].status, 'UNKNOWN');
});

test('private workspace namespaces include the target actor and enterprise without source authority ids', () => {
  const b = only('knowledge'), t = target(), first = planImport(b, t).operations[0].body.documentCode;
  t.actorId = 'another-actor'; const second = planImport(b, t).operations[0].body.documentCode;
  t.enterprise.id = 'another-enterprise'; const third = planImport(b, t).operations[0].body.documentCode;
  assert.equal(new Set([first, second, third]).size, 3); assert.match(first, /^migration-[a-f0-9]{56}$/);
  assert.ok(!first.includes(b.source.actorId));
});

test('full knowledge pagination checks all pre-existing conflicts and never silently truncates a changed collection', async () => {
  const b = only('knowledge'), op = planImport(b, target()).operations[0], p = port();
  for (let i = 0; i < 100; i++) seedKnowledge(p, { body: { documentCode: `unrelated-${i}`, title: 'unrelated', content: 'unchanged' } });
  seedKnowledge(p, op, { title: 'conflict on page 2' });
  await assert.rejects(execute(b, p, journal()), /KNOWLEDGE_CONFLICT/); assert.equal(writes(p).length, 0);
  assert.ok(p.calls.some(c => c.path.includes('page=2&pageSize=100')));
  const q = port(), json = q.json.bind(q);
  q.json = async (method, path, body) => {
    const response = await json(method, path, body);
    if (method === 'GET' && path.startsWith(ROOTS.knowledge + '?')) response.total = 1;
    return response;
  };
  await assert.rejects(execute(b, q, journal()), /PAGE_CHANGED/); assert.equal(writes(q).length, 0);
});

test('adopting an exact old inactive record never permits a status overwrite after a concurrent edit', async () => {
  const b = only('knowledge', v => { v.records.knowledge[0].status = 'inactive'; }), p = port(), j = journal();
  const op = planImport(b, target()).operations[0], existing = seedKnowledge(p, op), json = p.json.bind(p);
  p.json = async (method, path, body) => {
    if (method === 'GET' && path === ROOTS.knowledge + '/' + existing.id + '?enterpriseId=' + target().enterprise.id) {
      existing.status = 'active'; existing.updatedAt = '2026-12-07T00:00:00.010Z';
    }
    return json(method, path, body);
  };
  const r = await execute(b, p, j); assert.equal(r.status, 'UNKNOWN'); assert.equal(r.error.code, 'IMPORT_EXISTING_STATUS_CONFLICT');
  assert.equal(writes(p).length, 0); assert.equal(existing.status, 'active');
});

test('validating and freezing bundle/context precedes asynchronous client mutation', async () => {
  const b = only('marketing'), t = target(), p = port(t), j = journal(); let changed = false;
  const json = p.json.bind(p);
  p.json = async (...args) => { if (!changed) { changed = true; b.records.marketing[0].draft.product = 'mutated'; t.actorId = 'mutated'; } return json(...args); };
  const r = await execute(b, p, j, t); assert.equal(r.status, 'UNKNOWN'); // Owner returned a different actor; fail closed.
  assert.equal([...p.db.marketing.values()][0].draft.product, '测试产品');
});
