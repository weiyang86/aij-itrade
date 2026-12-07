import assert from 'node:assert/strict';
import test from 'node:test';
import { assetKey, canonical, digest, makeBundle, validateBundle } from './format.mjs';
import { exportBusiness } from './export.mjs';

const ROOT = '/client/plugins/ai-itrade';
const AT = '2026-12-07T10:00:00.000Z';
const SHA = 'cf14729dc0edb2cc92d1c44d894f23d9841a1c48';
const context = { actorId: 'actor-1', enterprise: { id: 'ent-1', workspaceId: 'workspace-1', synthetic: true,
  rights: { view: true, operate: false, export: true } }, apiOrigin: 'http://127.0.0.1:3656', environment: 'test' };
const selection = { marketing: 'all', trade: 'all', knowledge: 'all', catalog: 'all', includeHistory: true, includeFiles: true, includeDecisions: true };
const emptySelection = { marketing: [], trade: [], knowledge: [], catalog: [], includeHistory: false, includeFiles: false, includeDecisions: false };
const meta = { enterpriseId: 'ent-1', createdAt: AT, updatedAt: AT, synthetic: true };
const marketingDraft = { enterpriseId: 'ent-1', product: '便携储能 / 完整原文', markets: ['东南亚'], countries: ['越南'], languages: ['英语'], goal: '获取潜在客户询盘' };
const tradeDraft = { documentType: 'contract', text: '原始合同\n金额 USD 500.00\n保留所有行。', fields: [{ id: 'amount', label: '金额', value: 'USD 500.00', provenance: 'manual' }] };
const marketing = id => ({ ...meta, id, ownerMemberId: 'private-member', revision: 1, draft: structuredClone(marketingDraft), step: 3 });
const bytes = (originalName, mimeType, data = Buffer.from([0, 255, 13, 10, 195, 169, 0, 42])) => ({ originalName, mimeType,
  data: data.toString('base64'), size: data.length, sha256: digest(data) });
const original = bytes('原始合同.pdf', 'application/pdf');
const word = bytes('历史报告.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document');

function harness({ rich = false } = {}) {
  const lists = new Map(), fixed = new Map(), downloads = new Map(), calls = [], counts = new Map();
  let override, bytesOverride;
  const list = (path, rows) => lists.set(path, rows);
  const put = (path, value) => fixed.set(path, value);
  for (const path of ['/marketing-tasks', '/trade-documents', '/enterprise-knowledge/documents', '/industry-catalog/batches', '/campaigns', '/leads', '/analysis-decisions']) list(path, []);
  function task(value) {
    lists.get('/marketing-tasks').push(value);
    const path = `/marketing-tasks/${value.id}`;
    put(`${path}/export`, { format: 'ai-itrade-marketing-task/v1', exportedAt: AT, task: value });
    put(`${path}/versions`, [{ revision: 1, draft: value.draft, step: value.step, actorMemberId: 'private-member', createdAt: AT }]);
    list(`${path}/plans`, []); list(`${path}/plan-generations`, []); list(`/marketing-generation/${value.id}`, []);
  }
  if (rich) {
    task(marketing('m1'));
    const trades = ['t1', 't2'].map(id => ({ ...meta, id, ownerMemberId: 'private-member', revision: 1,
      sourceMode: id === 't1' ? 'text' : 'file', file: id === 't1' ? null : { id: 'file-1', originalName: original.originalName, mimeType: original.mimeType, size: original.size, status: 'ready' }, draft: structuredClone(tradeDraft), step: 4 }));
    list('/trade-documents', trades);
    for (const row of trades) {
      const path = `/trade-documents/${row.id}`;
      put(path, row); put(`${path}/versions`, [{ revision: 1, draft: row.draft, step: row.step, actorMemberId: 'private-member', createdAt: AT }]);
      for (const kind of ['recognitions', 'analyses', 'reports']) list(`${path}/${kind}`, []);
    }
    downloads.set('/trade-documents/t2/file', original);
    const recognition = { ...meta, id: 'rec1', recordId: 't1', sourceRevision: 1, sourceIsCurrent: true, requestedByCurrentMember: true,
      runId: 'private-run', status: 'failed', promptVersion: 'itrade-trade-recognition/v2', parseErrorCode: 'RECOGNITION_OUTPUT_INVALID', reviewedRevision: null };
    list('/trade-documents/t1/recognitions', [recognition]);
    put('/trade-documents/t1/recognitions/rec1', { recognition, suggestion: null, review: null, reviewerMemberId: null, traceId: 'private-trace' });
    const analysis = { ...meta, id: 'ana1', recordId: 't1', sourceRevision: 1, sourceIsCurrent: true, requestedByCurrentMember: true,
      runId: 'private-run', status: 'unknown', promptVersion: 'itrade-trade-analysis/v1', parseErrorCode: null, reviewRevision: 0 };
    list('/trade-documents/t1/analyses', [analysis]);
    put('/trade-documents/t1/analyses/ana1', { analysis, source: { revision: 1, draft: tradeDraft }, suggestion: null, review: null, traceId: 'private-trace' });
    list('/trade-documents/t1/analyses/ana1/reviews', []);
    const report = { id: 'report1', recordId: 't1', enterpriseId: 'ent-1', sourceRevision: 1, format: 'json', formatVersion: 1,
      title: '人工复核报告 / 未进行AI识别或风险分析', synthetic: true, createdBy: 'private-member', createdAt: AT };
    list('/trade-documents/t1/reports', [report]);
    put('/trade-documents/t1/reports/report1', { ...report, snapshot: { title: report.title, enterprise: { id: 'ent-1', name: '合成企业', synthetic: true },
      source: { recordId: 't1', sourceRevision: 1, sourceMode: 'text', draft: tradeDraft, originalFile: null } } });
    downloads.set('/trade-documents/t1/reports/report1/word', word);

    const knowledge = { id: 'knowledge1', workspaceId: 'workspace-1', documentCode: 'enterprise-doc', title: '完整企业资料标题',
      content: '企业知识当前正文\n含中文及空行。\n\n尾行', status: 'inactive', sourceFilename: '企业原文.txt', sourceChecksum: digest('source'), createdAt: AT, updatedAt: AT };
    list('/enterprise-knowledge/documents', [knowledge]); put('/enterprise-knowledge/documents/knowledge1', knowledge);
    const versions = [1, 2].map(revision => ({ documentId: knowledge.id, revision, title: knowledge.title,
      content: revision === 2 ? knowledge.content : '旧版资料原文', status: revision === 2 ? 'inactive' : 'active',
      sourceFilename: knowledge.sourceFilename, sourceChecksum: knowledge.sourceChecksum, actorMemberId: 'private-member', createdAt: AT }));
    list('/enterprise-knowledge/documents/knowledge1/versions', versions.slice().reverse());
    for (const v of versions) put(`/enterprise-knowledge/documents/knowledge1/versions/${v.revision}`, v);

    const batch = { id: 'b1', industry: 'sample-industry-1', theme: 'compliance', format: 'text', inputDigest: digest('batch'),
      status: 'partial_failed', totalRows: 3, importedRows: 1, duplicateRows: 1, invalidRows: 1, createdAt: AT };
    list('/industry-catalog/batches', [batch]);
    const rows = [{ id: 'row1', rowNumber: 1, status: 'imported', documentId: 'catalog1', revision: 2, checksum: digest('行业保存正文'), inputDigest: digest('row1'), errorCode: null },
      { id: 'row2', rowNumber: 2, status: 'invalid', documentId: null, revision: null, checksum: null, inputDigest: digest('row2'), errorCode: 'INVALID_DOCUMENT_FIELDS' },
      { id: 'row3', rowNumber: 3, status: 'duplicate', documentId: 'catalog1', revision: 2, checksum: digest('行业保存正文'), inputDigest: digest('row3'), errorCode: null }];
    put('/industry-catalog/batches/b1', { ...batch, rows, idempotentReplay: false });
    for (const row of rows.filter(row => row.documentId)) put(`/industry-catalog/sources/${row.id}`, { rowId: row.id, batchId: 'b1', documentId: row.documentId,
      documentCode: 'catalog-doc', revision: 2, checksum: row.checksum, title: '原保存标题', content: '行业保存正文', savedAt: AT, sourceState: 'SAVED_VERSION' });

    const plan = { ...meta, planId: 'plan1', recordId: 'm1', sourceRevision: 1, taskDigest: digest('task'), sourceIsCurrent: true,
      sources: [{ sourceId: 'source1', title: '来源标题', contentSha256: digest('source'), authorMemberId: 'private-member', sourceRevision: 1 }],
      status: 'succeeded', resultRevision: 1, runId: 'private-run', traceId: 'private-trace', failure: null,
      outcomeUncertain: false, capabilities: { canExport: true } };
    const planVersion = { revision: 1, content: { observations: [{ text: '方案观察全文', quote: '保留原引文', sourceId: 'source1', sourceRevision: 1, start: 0, end: 5 }],
      toVerify: ['待确认原文'], audienceHypotheses: [], contentThemes: [], nextSteps: [] }, origin: 'generated', actorMemberId: 'private-member', runId: 'private-run', traceId: 'private-trace', createdAt: AT };
    list('/marketing-tasks/m1/plans', [plan]); put('/marketing-tasks/m1/plans/plan1', { plan, versions: [planVersion] });
    put('/marketing-tasks/m1/plans/plan1/versions/1/export', { format: 'ai-itrade-marketing-plan/v1', exportedAt: AT, plan, version: planVersion });
    const failedPlan = { ...plan, planId: 'plan-failed', status: 'failed', resultRevision: 0, failure: 'MODEL_FAILED' };
    lists.get('/marketing-tasks/m1/plans').push(failedPlan); put('/marketing-tasks/m1/plans/plan-failed', { plan: failedPlan, versions: [] });
    const gen = { ...meta, id: 'gen1', recordId: 'm1', sourceRevision: 1, sourceIsCurrent: true, language: '英语', status: 'succeeded',
      resultRevision: 1, requestedByCurrentMember: true, runId: 'private-run', promptVersion: 'itrade-marketing/v1', errorCode: null, outcomeUncertain: false };
    const version = { revision: 1, text: '营销成果完整正文\n第二行', origin: 'edited', actorMemberId: 'private-member', runId: 'private-run', promptVersion: 'itrade-marketing/v1', createdAt: AT };
    const planBinding = { generationId: 'gen1', recordId: 'm1', enterpriseId: 'ent-1', sourceRevision: 1, planId: 'plan1', planRevision: 1, sources: plan.sources };
    list('/marketing-generation/m1', [gen]); put('/marketing-generation/m1/requests/gen1', { generation: gen, versions: [version], planBinding });
    put('/marketing-generation/m1/requests/gen1/versions/1/export', { format: 'ai-itrade-marketing-result/v1', exportedAt: AT, generation: gen, source: { revision: 1, draft: marketingDraft }, version, planBinding });
    list('/marketing-tasks/m1/plan-generations', [{ ...gen, planBinding }]);
    put('/marketing-tasks/m1/plan-generations/gen1', { generation: gen, versions: [version], planBinding });
    const campaign = { ...meta, id: 'c1', taskId: 'm1', generationId: 'gen1', resultRevision: 1, sourceTaskRevision: 1, revision: 2,
      status: 'draft', heading: '活动原始标题', createdByMemberId: 'private-member' };
    const template = { heading: campaign.heading, body: '活动正文完整保存', ctaText: '联系' };
    list('/campaigns', [campaign]); put('/campaigns/c1', { campaign, template, sourceText: version.text });
    list('/campaigns/c1/versions', [2, 1].map(revision => ({ revision, template, actorMemberId: 'private-member', createdAt: AT })));
    const lead = { ...meta, id: 'l1', publicationId: null, campaignId: 'c1', sourceRecordId: 'm1', source: 'manual',
      recordedByMemberId: 'private-member', recordedByName: '账号姓名', contactName: '业务联系人', email: 'buyer@example.test', company: '客户企业',
      phone: '+123', message: '线索正文', consent: null, consentAt: null, status: 'contacted', note: '业务备注全文', revision: 2 };
    list('/leads', [lead]); put('/leads/l1', { lead, changes: [{ revision: 2, status: 'contacted', note: '变更原文2', actorMemberId: 'private-member', createdAt: AT }] });

    for (const [index, status] of ['failed', 'succeeded', 'empty'].entries()) {
      const question = { id: `d${index}`, enterpriseId: 'ent-1', questionId: 'd7', title: '业务综合分析报告', days: 7, status,
        runId: 'private-run', traceId: 'private-trace', createdAt: AT, updatedAt: AT, errorCode: status === 'failed' ? 'MODEL_FAILED' : null };
      lists.get('/analysis-decisions').push(question);
      put(`/analysis-decisions/${question.id}`, { question, snapshot: { enterpriseId: 'ent-1', synthetic: true, metrics: [], sources: [], sourceRecordIds: [] },
        answer: status === 'succeeded' ? { summary: '综合分析完整正文', observations: [], nextChecks: [] } : null });
      downloads.set(`/analysis-decisions/${question.id}/word`, word);
    }
  }
  const client = {
    async json(method, path, body) {
      calls.push({ method, path, body }); assert.equal(method, 'GET'); assert.equal(body, undefined);
      assert.ok(!/refresh|generate|query|publish/.test(path), 'no AI or write actions');
      const url = new URL(path, 'https://adapter.invalid'); assert.equal(url.origin, 'https://adapter.invalid');
      assert.ok(url.pathname.startsWith(ROOT)); assert.equal(url.searchParams.get('enterpriseId'), 'ent-1');
      const route = url.pathname.slice(ROOT.length), count = (counts.get(path) ?? 0) + 1; counts.set(path, count);
      const replacement = override?.({ route, url, count, path });
      if (replacement !== undefined) return structuredClone(replacement);
      if (lists.has(route)) {
        const page = Number(url.searchParams.get('page')), pageSize = Number(url.searchParams.get('pageSize'));
        assert.equal(pageSize, 20); assert.ok(page >= 1);
        const rows = lists.get(route);
        return structuredClone({ items: rows.slice((page - 1) * pageSize, page * pageSize), total: rows.length, page, pageSize });
      }
      assert.ok(fixed.has(route), `unknown original reader ${route}`);
      const result = structuredClone(fixed.get(route));
      if ('exportedAt' in result) result.exportedAt = new Date(Date.parse(AT) + count * 1000).toISOString();
      return result;
    },
    async bytes(path) {
      calls.push({ method: 'BYTES', path });
      const url = new URL(path, 'https://adapter.invalid'); assert.equal(url.searchParams.get('enterpriseId'), 'ent-1');
      const route = url.pathname.slice(ROOT.length), replacement = bytesOverride?.(route);
      if (replacement !== undefined) return structuredClone(replacement);
      assert.ok(downloads.has(route), `unknown original download ${route}`); return structuredClone(downloads.get(route));
    },
  };
  return { client, calls, lists, fixed, downloads, task, list, put, setOverride: fn => { override = fn; }, setBytesOverride: fn => { bytesOverride = fn; },
    run: options => exportBusiness({ client, context, selection, sourceSha: SHA, ...options }) };
}

test('full original reader graph preserves bodies, revisions, failed statuses and byte fidelity; validates format', async () => {
  const h = harness({ rich: true }), events = [];
  const result = await h.run({ onProgress: event => events.push(event) });
  const bundle = makeBundle(result); assert.equal(validateBundle(bundle), bundle);
  assert.deepEqual(result.completeness.counts, { marketing: 1, trade: 2, knowledge: 1, catalog: 2, archives: 17 });
  assert.equal(result.records.knowledge[0].sourceRevision, 2);
  assert.equal(result.records.knowledge[0].status, 'inactive');
  assert.deepEqual(result.records.trade[0].draft, tradeDraft);
  assert.equal(result.records.catalog[0].snapshot.sourceState, 'SAVED_VERSION');
  assert.equal(result.records.catalog[0].content, '行业保存正文');
  assert.ok(result.records.archives.some(row => row.kind === 'trade-recognitions' && row.snapshot.data.recognition.status === 'failed'));
  assert.ok(result.records.archives.some(row => row.kind === 'trade-analyses' && row.snapshot.data.analysis.status === 'unknown'));
  assert.ok(result.records.archives.some(row => row.kind === 'marketing-plan' && row.snapshot.data.plan.status === 'failed' && row.snapshot.data.versions.length === 0));
  assert.ok(result.records.archives.some(row => row.kind === 'analysis-decision' && row.snapshot.data.question.status === 'failed' && row.fileKey === null));
  assert.ok(result.records.archives.find(row => row.kind === 'trade-analyses').snapshot.sourceNote.includes('unknown'));
  const lead = result.records.archives.find(row => row.kind === 'lead');
  assert.equal(lead.snapshot.data.lead.email, 'buyer@example.test'); assert.equal(lead.snapshot.data.changes[0].note, '变更原文2');
  assert.equal(result.assets.length, 2); assert.ok(result.assets.some(a => a.role === 'archive' && a.originalName.endsWith('.docx')));
  const attachment = result.assets.find(a => a.role === 'trade-original');
  assert.equal(attachment.data, original.data); assert.equal(attachment.sha256, original.sha256); assert.equal(attachment.key, assetKey(original));
  assert.equal(Buffer.from(attachment.data, 'base64').compare(Buffer.from(original.data, 'base64')), 0);
  const text = canonical(result); assert.ok(!text.includes('private-member') && !text.includes('private-run') && !text.includes('private-trace') && !text.includes('账号姓名'));
  assert.ok(!h.calls.some(c => c.path.includes('/analysis-decisions/d0/word')));
  assert.ok(h.calls.every(c => ['GET', 'BYTES'].includes(c.method)));
  assert.ok(events.length && events.every(e => Object.keys(e).sort().join() === 'category,done,total' && Number.isInteger(e.done) && Number.isInteger(e.total)));
  const second = makeBundle(await h.run()); assert.equal(second.packageId, bundle.packageId, 'fresh export timestamps do not change content identity');
});

test('complete bounded pagination and exact collection selection at page boundaries', async () => {
  const h = harness();
  for (let i = 1; i <= 41; i++) h.task(marketing(`m${i}`));
  const result = await h.run({ selection: { ...emptySelection, marketing: 'all' } });
  assert.equal(result.records.marketing.length, 41);
  for (const page of [1, 2, 3]) assert.equal(h.calls.filter(c => c.path.includes(`/marketing-tasks?enterpriseId=ent-1&page=${page}&`)).length, 2);
  const selected = await h.run({ selection: { ...emptySelection, marketing: ['m21', 'm41'] } });
  assert.deepEqual(selected.records.marketing.map(r => r.sourceId), ['m21', 'm41']);
});

test('explicit unavailable selections, duplicate IDs and malformed flags reject without silently narrowing scope', async () => {
  for (const kind of ['marketing', 'trade', 'knowledge', 'catalog']) {
    const h = harness(); await assert.rejects(h.run({ selection: { ...emptySelection, [kind]: ['missing'] } }), /EXPORT_SELECTION_UNAVAILABLE/);
  }
  const h = harness();
  await assert.rejects(h.run({ selection: { ...emptySelection, marketing: ['m1', 'm1'] } }), /EXPORT_SELECTION_DUPLICATE/);
  await assert.rejects(h.run({ selection: { ...emptySelection, includeHistory: 'true' } }), /EXPORT_SELECTION_INVALID/);
  assert.equal(h.calls.length, 0);
});

test('requires supplied view AND export and never treats operate as export', async () => {
  for (const rights of [{ view: true, operate: true, export: false }, { view: false, operate: true, export: true }]) {
    const h = harness(); await assert.rejects(h.run({ context: { ...context, enterprise: { ...context.enterprise, rights } } }), /EXPORT_RIGHTS_REQUIRED/);
    assert.equal(h.calls.length, 0);
  }
});

test('original marketing export owner rejects are propagated with no view fallback', async () => {
  const h = harness(); h.task(marketing('m1'));
  h.setOverride(({ route }) => { if (route.endsWith('/export')) throw Object.assign(new Error('safe denied'), { status: 403, code: 'FORBIDDEN' }); });
  await assert.rejects(h.run({ selection: { ...emptySelection, marketing: 'all' } }), error => error.status === 403 && error.code === 'FORBIDDEN');
  assert.ok(!h.calls.some(c => c.path.startsWith(`${ROOT}/marketing-tasks/m1?`)));
});

test('rejects mixed enterprise, workspace and server classification, including nested report sources', async () => {
  for (const [route, modify, message] of [
    ['/marketing-tasks/m1/export', row => { row.task.enterpriseId = 'other'; }, /EXPORT_MIXED_ENTERPRISE/],
    ['/enterprise-knowledge/documents/knowledge1', row => { row.workspaceId = 'other'; }, /EXPORT_MIXED_WORKSPACE/],
    ['/trade-documents/t1', row => { row.synthetic = false; }, /EXPORT_MIXED_CLASSIFICATION/],
    ['/trade-documents/t1/reports/report1', row => { row.snapshot.enterprise.id = 'other'; }, /EXPORT_MIXED_ENTERPRISE/],
  ]) {
    const h = harness({ rich: true }); modify(h.fixed.get(route)); await assert.rejects(h.run(), message);
  }
});

test('refuses changed exact DTO bodies even when timestamps and revisions are unchanged', async () => {
  const h = harness(); h.task(marketing('m1'));
  h.setOverride(({ route, count }) => { if (route === '/marketing-tasks/m1/export' && count === 2) return { ...h.fixed.get(route), task: { ...marketing('m1'), draft: { ...marketingDraft, product: '并发修改' } } }; });
  await assert.rejects(h.run({ selection: { ...emptySelection, marketing: 'all' } }), /EXPORT_SOURCE_CHANGED/);
});

test('rejects changed collections on the final before/after pass', async () => {
  const h = harness(); h.task(marketing('m1'));
  h.setOverride(({ route, count }) => route === '/marketing-tasks' && count === 2 ? { items: [], total: 0, page: 1, pageSize: 20 } : undefined);
  await assert.rejects(h.run({ selection: { ...emptySelection, marketing: 'all' } }), /EXPORT_SOURCE_CHANGED/);
});

test('pagination refuses inconsistent totals, short pages, repeated IDs, wrong page and hard limits', async () => {
  for (const mode of ['total', 'short', 'duplicate', 'wrong-page', 'limit']) {
    const h = harness(); for (let i = 0; i < 21; i++) h.task(marketing(`m${i}`));
    h.setOverride(({ route, url }) => {
      if (route !== '/marketing-tasks') return;
      const page = Number(url.searchParams.get('page'));
      if (mode === 'limit') return { items: [], total: 10001, page, pageSize: 20 };
      if (mode === 'wrong-page') return { items: [], total: 21, page: 99, pageSize: 20 };
      if (mode === 'short') return { items: [marketing('m0')], total: 21, page, pageSize: 20 };
      if (page === 2) return { items: [marketing(mode === 'duplicate' ? 'm0' : 'm20')], total: mode === 'total' ? 22 : 21, page, pageSize: 20 };
    });
    await assert.rejects(h.run({ selection: { ...emptySelection, marketing: 'all' } }), /EXPORT_(PAGINATION|SOURCE_CHANGED)/);
  }
});

test('rechecks original authorization after reading and fails closed', async () => {
  const h = harness(); h.task(marketing('m1'));
  h.setOverride(({ route, count }) => { if (route === '/marketing-tasks/m1/export' && count === 2) throw Object.assign(new Error('safe revoked'), { status: 403 }); });
  await assert.rejects(h.run({ selection: { ...emptySelection, marketing: 'all' } }), e => e.status === 403);
});

test('file failure, noncanonical base64, checksum, size, metadata and unsafe names all reject', async () => {
  for (const mutation of [
    () => { throw Object.assign(new Error('safe file denied'), { status: 403 }); },
    a => ({ ...a, data: a.data + '\n' }), a => ({ ...a, sha256: digest('wrong') }), a => ({ ...a, size: a.size + 1 }),
    a => ({ ...a, originalName: '../secret.pdf' }), a => ({ ...a, mimeType: 'text/plain' }), a => ({ ...a, originalName: 'renamed.pdf' }),
  ]) {
    const h = harness({ rich: true }); h.setBytesOverride(route => route.endsWith('/file') ? mutation(original) : undefined);
    await assert.rejects(h.run(), e => e.status === 403 || /EXPORT_/.test(e.message));
  }
});

test('asset deduplication includes full name and MIME key and preserves distinct names', async () => {
  const h = harness({ rich: true });
  for (const [id, attachment] of [['t3', original], ['t4', { ...original, originalName: '另一个原名.pdf' }], ['t5', { ...original, mimeType: 'text/plain' }]]) {
    const current = { ...structuredClone(h.fixed.get('/trade-documents/t2')), id, file: { id: `file-${id}`, originalName: attachment.originalName, mimeType: attachment.mimeType, size: attachment.size, status: 'ready' } };
    h.lists.get('/trade-documents').push(current); h.put(`/trade-documents/${id}`, current); h.downloads.set(`/trade-documents/${id}/file`, attachment);
  }
  const result = await h.run({ selection: { ...emptySelection, trade: 'all', includeFiles: true } });
  assert.equal(result.assets.length, 3); assert.equal(result.records.trade[1].fileKey, result.records.trade[2].fileKey);
  assert.notEqual(result.records.trade[2].fileKey, result.records.trade[3].fileKey);
  assert.notEqual(result.records.trade[2].fileKey, result.records.trade[4].fileKey);
});

test('file exclusion keeps file-backed current drafts honestly archival only', async () => {
  const h = harness({ rich: true }), result = await h.run({ selection: { ...emptySelection, trade: 'all' } });
  assert.equal(result.records.trade.length, 1); assert.equal(result.records.archives[0].kind, 'trade-file-draft');
  assert.deepEqual(result.records.archives[0].snapshot.data.draft, tradeDraft);
  assert.equal(result.assets.length, 0); assert.ok(!h.calls.some(c => c.method === 'BYTES'));
  makeBundle(result);
});

test('never claims a truncated or gapped history is complete, including the original lead 100-change window', async () => {
  for (const route of ['/marketing-tasks/m1/versions', '/marketing-generation/m1/requests/gen1', '/leads/l1']) {
    const h = harness({ rich: true });
    if (route.endsWith('/versions')) h.put(route, []);
    else if (route.includes('/requests/')) h.fixed.get(route).versions = [];
    else {
      const lead = h.lists.get('/leads')[0]; lead.revision = 102;
      h.fixed.get(route).changes = Array.from({ length: 100 }, (_, i) => ({ revision: 102 - i, status: 'new', note: '原文', createdAt: AT }));
    }
    await assert.rejects(h.run(), /EXPORT_HISTORY_INCOMPLETE/);
  }
});

test('readable analysis review history is paginated, exact version checked and archived', async () => {
  const h = harness({ rich: true }), route = '/trade-documents/t1/analyses/ana1';
  h.fixed.get(route).analysis.reviewRevision = 21;
  const reviews = Array.from({ length: 21 }, (_, i) => ({ revision: 21 - i, summary: `人工复核原文${i}`, items: [], confirmedBy: 'private-member', confirmedAt: AT }));
  h.list(`${route}/reviews`, reviews);
  for (const row of reviews) h.put(`${route}/reviews/${row.revision}`, row);
  const result = await h.run();
  assert.equal(result.records.archives.find(r => r.kind === 'trade-analyses').snapshot.data.reviews.length, 21);
  assert.ok(h.calls.some(c => c.path.includes('/reviews?enterpriseId=ent-1&page=2&')));
});

test('secrets reject rather than disappear and source comes only from supplied context', async () => {
  const h = harness(); h.task(marketing('m1'));
  h.fixed.get('/marketing-tasks/m1/export').task.password = 'forbidden';
  await assert.rejects(h.run({ selection: { ...emptySelection, marketing: 'all' } }), /EXPORT_SECRET_OR_RESERVED_KEY/);
  const empty = harness(), result = await empty.run({ selection: emptySelection });
  assert.equal(result.source.actorId, context.actorId); assert.equal(result.source.synthetic, true); assert.equal(empty.calls.length, 0);
  await assert.rejects(empty.run({ selection: emptySelection, sourceSha: 'bad' }));
  await assert.rejects(empty.run({ selection: emptySelection, context: { ...context, apiOrigin: 'https://example.test/path' } }));
});

test('export version mismatches and mismatched source record IDs refuse the package', async () => {
  for (const mutate of [
    h => { h.fixed.get('/marketing-tasks/m1/plans/plan1/versions/1/export').version = { revision: 1, content: { summary: 'different' } }; },
    h => { h.fixed.get('/marketing-generation/m1/requests/gen1/versions/1/export').source.revision = 2; },
    h => { h.fixed.get('/trade-documents/t1/recognitions/rec1').recognition.recordId = 'other-record'; },
  ]) {
    const h = harness({ rich: true }); mutate(h); await assert.rejects(h.run(), /EXPORT_(SOURCE_CHANGED|REVISION_INVALID|RECORD_MISMATCH)/);
  }
});

test('format failures and mismatches expose safe error codes without private response diagnostics', async () => {
  const h = harness(); h.task(marketing('m1'));
  h.fixed.get('/marketing-tasks/m1/export').task.draft.goal = 'invalid business value';
  await assert.rejects(h.run({ selection: { ...emptySelection, marketing: 'all' } }), e => e.message === 'EXPORT_FORMAT_INVALID' && !('actual' in e));
  const fileHarness = harness({ rich: true });
  fileHarness.setBytesOverride(route => route.endsWith('/file') ? { ...original, originalName: 'PRIVATE_FILE_NAME.pdf' } : undefined);
  await assert.rejects(fileHarness.run(), e => e.message === 'EXPORT_FILE_CHANGED' && !JSON.stringify(e).includes('PRIVATE_FILE_NAME'));
});

test('knowledge or catalog read failures reject the whole export and never fabricate empty results', async () => {
  for (const route of ['/enterprise-knowledge/documents', '/industry-catalog/sources/row1']) {
    const h = harness({ rich: true });
    h.setOverride(({ route: read }) => { if (read === route) throw Object.assign(new Error('safe unavailable'), { status: 409, code: 'SOURCE_UNAVAILABLE' }); });
    await assert.rejects(h.run(), e => e.status === 409 && e.code === 'SOURCE_UNAVAILABLE');
  }
});

test('pending/null original outcomes are retained with a source note without generating a terminal result', async () => {
  for (const status of ['queued', 'running', null]) {
    const h = harness({ rich: true }); h.fixed.get('/trade-documents/t1/recognitions/rec1').recognition.status = status;
    const result = await h.run();
    const archived = result.records.archives.find(row => row.kind === 'trade-recognitions');
    assert.equal(archived.snapshot.data.recognition.status, status); assert.equal(archived.snapshot.data.suggestion, null);
    assert.ok(archived.snapshot.sourceNote.includes(String(status)));
  }
});

test('archive downloads must retain DOCX MIME and format limits reject invalid current bodies', async () => {
  const h = harness({ rich: true });
  h.setBytesOverride(route => route.endsWith('/word') ? { ...word, mimeType: 'text/html' } : undefined);
  await assert.rejects(h.run(), /EXPORT_FILE_TYPE/);
  const trade = harness({ rich: true });
  trade.fixed.get('/trade-documents/t1').draft.fields[0].value = 'x'.repeat(4001);
  await assert.rejects(trade.run(), /EXPORT_FORMAT_INVALID/);
});

// Real owner shape: jsonb_agg(timestamp without time zone) produces a zone-free string;
// its Node Asia/Shanghai parse is 8 hours behind direct Prisma Date serialization.
function marketingReaderMismatch(h) {
  const canonicalTask = structuredClone(h.lists.get('/marketing-tasks')[0]);
  h.fixed.get(`/marketing-tasks/${canonicalTask.id}/export`).task = canonicalTask;
  h.lists.get('/marketing-tasks')[0] = { ...canonicalTask,
    createdAt: new Date(canonicalTask.createdAt.slice(0, -1) + '+08:00').toISOString() };
  return canonicalTask;
}

test('real marketing JSON list timestamp shape accepts canonical export creation time and retains strict per-reader checks', async () => {
  const h = harness({ rich: true }), current = marketingReaderMismatch(h);
  const result = await h.run();
  assert.equal(result.records.marketing[0].createdAt, current.createdAt);
  assert.equal(result.records.marketing[0].snapshot.createdAt, current.createdAt);
  assert.equal(result.records.marketing[0].updatedAt, current.updatedAt);
  assert.equal(result.records.archives.find(row => row.kind === 'marketing-versions').createdAt, current.createdAt);
  assert.ok(result.completeness.notes.some(note => note.includes('original export.task reader') && note.includes('independently rechecked')));
  assert.equal(h.calls.filter(c => c.path.includes('/marketing-tasks?enterpriseId=ent-1&')).length, 2);
  assert.equal(h.calls.filter(c => c.path.includes('/marketing-tasks/m1/export?')).length, 2);
  validateBundle(makeBundle(result));
});

test('marketing timestamp compatibility never relaxes updatedAt, revision, draft or any other field', async () => {
  for (const mutate of [
    row => { row.updatedAt = '2026-12-07T10:00:00.001Z'; },
    row => { row.revision += 1; },
    row => { row.draft.product = 'changed business content'; },
    row => { row.ownerMemberId = 'changed-owner'; },
    row => { row.step = 4; },
  ]) {
    const h = harness({ rich: true }); marketingReaderMismatch(h);
    const changed = structuredClone(h.lists.get('/marketing-tasks')[0]); mutate(changed);
    h.lists.get('/marketing-tasks')[0] = changed;
    await assert.rejects(h.run(), /EXPORT_SOURCE_CHANGED/);
  }
  for (const value of ['not-a-time', '2026-12-07T02:00:00', null]) {
    const h = harness({ rich: true }); marketingReaderMismatch(h);
    h.lists.get('/marketing-tasks')[0].createdAt = value;
    await assert.rejects(h.run(), /EXPORT_TIME_INVALID/);
  }
});

test('real marketing reader mismatch still refuses final list or export time, revision and body changes', async () => {
  for (const reader of ['list', 'export']) {
    for (const field of ['createdAt', 'updatedAt', 'revision', 'draft']) {
      const h = harness({ rich: true }); marketingReaderMismatch(h);
      h.setOverride(({ route, count }) => {
        if (count !== 2 || route !== (reader === 'list' ? '/marketing-tasks' : '/marketing-tasks/m1/export')) return;
        const row = structuredClone(reader === 'list' ? h.lists.get(route)[0] : h.fixed.get(route).task);
        if (field === 'draft') row.draft.product = 'private changed body';
        else if (field === 'revision') row.revision += 1;
        else row[field] = new Date(Date.parse(row[field]) + 1).toISOString();
        return reader === 'list' ? { items: [row], total: 1, page: 1, pageSize: 20 } : { ...h.fixed.get(route), task: row };
      });
      await assert.rejects(h.run(), /EXPORT_SOURCE_CHANGED/, `${reader} ${field}`);
    }
  }
});

test('other current and archive owners keep exact summary/detail timestamp comparison', async () => {
  const cases = [
    ['/trade-documents', '/trade-documents/t1', null],
    ['/marketing-tasks/m1/plans', '/marketing-tasks/m1/plans/plan1', 'plan'],
    ['/marketing-generation/m1', '/marketing-generation/m1/requests/gen1', 'generation'],
    ['/marketing-tasks/m1/plan-generations', '/marketing-tasks/m1/plan-generations/gen1', 'generation'],
    ['/campaigns', '/campaigns/c1', 'campaign'],
    ['/leads', '/leads/l1', 'lead'],
    ['/trade-documents/t1/recognitions', '/trade-documents/t1/recognitions/rec1', 'recognition'],
    ['/trade-documents/t1/analyses', '/trade-documents/t1/analyses/ana1', 'analysis'],
    ['/trade-documents/t1/reports', '/trade-documents/t1/reports/report1', null],
    ['/enterprise-knowledge/documents', '/enterprise-knowledge/documents/knowledge1', null],
    ['/industry-catalog/batches', '/industry-catalog/batches/b1', null],
    ['/analysis-decisions', '/analysis-decisions/d0', 'question'],
  ];
  for (const [listRoute, detailRoute, wrapper] of cases) {
    const h = harness({ rich: true }); marketingReaderMismatch(h);
    const detail = h.fixed.get(detailRoute), row = structuredClone(wrapper ? detail[wrapper] : detail);
    row.createdAt = new Date(Date.parse(row.createdAt) - 8 * 3600000).toISOString();
    h.put(detailRoute, wrapper ? { ...detail, [wrapper]: row } : row);
    await assert.rejects(h.run(), /EXPORT_SOURCE_CHANGED/, listRoute);
  }
});

function setLeadHistory(h, currentRevision, revisions) {
  const lead = h.lists.get('/leads')[0]; lead.revision = currentRevision;
  h.fixed.get('/leads/l1').lead = lead;
  h.fixed.get('/leads/l1').changes = revisions.map(revision => ({ revision, status: 'contacted', note: `原变更正文${revision}`, actorMemberId: 'private-member', createdAt: AT }));
}

test('original lead creation has empty revision-1 changes; updates preserve complete 2..current history through the 100-change boundary', async () => {
  for (const currentRevision of [1, 2, 4, 101]) {
    const h = harness({ rich: true });
    const revisions = Array.from({ length: currentRevision - 1 }, (_, i) => currentRevision - i);
    setLeadHistory(h, currentRevision, revisions);
    const result = await h.run(), archived = result.records.archives.find(row => row.kind === 'lead');
    assert.equal(archived.sourceRevision, currentRevision);
    assert.equal(archived.snapshot.data.lead.revision, currentRevision);
    assert.deepEqual(archived.snapshot.data.changes.map(row => row.revision), revisions);
    assert.ok(!archived.snapshot.data.changes.some(row => row.revision === 1));
    assert.ok(archived.snapshot.sourceNote.includes('no immutable revision-1 snapshot') && archived.snapshot.sourceNote.includes('none is reconstructed'));
    assert.ok(result.completeness.notes.some(note => note.includes('no immutable revision-1 snapshot') && note.includes('no initial snapshot is reconstructed')));
    if (currentRevision > 1) assert.equal(archived.snapshot.data.changes[0].note, `原变更正文${currentRevision}`);
    validateBundle(makeBundle(result));
  }
});

test('lead update history still rejects gaps, duplicates, revision 1, unexpected future rows and truncated windows', async () => {
  for (const [currentRevision, changes] of [
    [2, []], [4, [4, 2]], [4, [4, 4, 2]], [4, [4, 3, 1]], [4, [5, 3, 2]], [1, [1]],
    [102, Array.from({ length: 100 }, (_, i) => 102 - i)],
    [102, Array.from({ length: 101 }, (_, i) => 102 - i)],
  ]) {
    const h = harness({ rich: true }); setLeadHistory(h, currentRevision, changes);
    await assert.rejects(h.run(), /EXPORT_HISTORY_INCOMPLETE/);
  }
});

test('complete lead changes remain subject to final exact detail and collection rereads', async () => {
  for (const field of ['changes-note', 'changes-time', 'changes-revision', 'lead-revision', 'lead-note', 'lead-list']) {
    const h = harness({ rich: true }); setLeadHistory(h, 3, [3, 2]);
    h.setOverride(({ route, count }) => {
      if (count !== 2) return;
      if (field === 'lead-list' && route === '/leads') {
        const row = structuredClone(h.lists.get(route)[0]); row.revision = 4;
        return { items: [row], total: 1, page: 1, pageSize: 20 };
      }
      if (route !== '/leads/l1' || field === 'lead-list') return;
      const detail = structuredClone(h.fixed.get(route));
      if (field === 'changes-note') detail.changes[0].note = 'changed private body';
      if (field === 'changes-time') detail.changes[0].createdAt = '2026-12-07T10:00:00.001Z';
      if (field === 'changes-revision') detail.changes[0].revision = 4;
      if (field === 'lead-revision') detail.lead.revision = 4;
      if (field === 'lead-note') detail.lead.note = 'changed note';
      return detail;
    });
    await assert.rejects(h.run(), /EXPORT_SOURCE_CHANGED/, field);
  }
});
