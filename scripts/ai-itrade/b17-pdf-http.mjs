// Root-only real FileAsset -> existing parser -> original trade source acceptance.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createB9TestHttp } from './b9-test-http.mjs';
assert.deepEqual(process.argv.slice(2), ['--execute']);
const h = await createB9TestHttp(), a = h.fixture.enterprises[0], b = h.fixture.enterprises[1];
const base = '/client/ai-itrade/trade-pdf-imports', qs = '?enterpriseId=' + a.id;
const samples = resolve(h.root, '.artifacts/itrade-test/B17-pdf-samples'), checks = [], imports = [];
const marker = 'b17_' + randomUUID().replaceAll('-', '').slice(0, 16);
let stage = 'ready', seq = 0, temporary;
const pass = name => checks.push({ name, status: 'PASS', evidence: 'LIVE_HTTP' });
const input = (file, kind, suffix = kind) => ({ enterpriseId: a.id, fileAssetId: file.id, documentType: kind,
  expectedChecksum: file.checksum, idempotencyKey: marker + '_' + suffix });
const create = (name, body, expected = 201, actor = 0) => h.client(actor, name, base, expected, { method: 'POST', body });
async function upload(name, bytes) {
  const body = new FormData(); body.append('file', new Blob([bytes], { type: 'application/pdf' }), marker + '_' + name + '.pdf');
  return (await h.client(0, 'upload_' + (++seq), '/client/files', 201, { method: 'POST', body })).data;
}
async function pdf(pages, options = {}) {
  const PDF = createRequire(resolve(h.root, 'apps/api/package.json'))('pdfkit'), doc = new PDF(options), chunks = [];
  const done = new Promise((yes, no) => { doc.on('data', v => chunks.push(v)); doc.on('end', () => yes(Buffer.concat(chunks))); doc.on('error', no); });
  pages.forEach((text, i) => { if (i) doc.addPage(); if (text) doc.text(text); }); doc.end(); return done;
}
try {
  await h.anonymous('pdf_ready', '/ready', 200); for (const actor of [0, 1, 2, 4]) await h.login(actor);
  await h.anonymous('pdf_anonymous', base + qs, 401);
  await h.client(1, 'pdf_cross_enterprise', base + '?enterpriseId=' + b.id, 403);
  const beforeKnowledge = Number((await h.sql('SELECT count(*)::int n FROM ai_knowledge_document')).rows[0].n);
  stage = 'three-real-pdfs';
  for (const kind of ['contract', 'invoice', 'packing-list']) {
    const file = await upload(kind, readFileSync(resolve(samples, kind + '.pdf'))), body = input(file, kind);
    const preview = (await h.client(0, 'preview_' + kind, base + '/preview', 201, { method: 'POST', body: {
      enterpriseId: a.id, fileAssetId: file.id, documentType: kind } })).data;
    assert.match(preview.content, /B17 SYNTHETIC/); assert.equal(preview.pageCount, kind === 'contract' ? 2 : 1);
    const item = (await create('create_' + kind, body)).data;
    imports.push({ kind, item, input: body }); assert.equal(item.sourceRevision, 1); assert.equal(item.content, preview.content);
    const source = (await h.client(0, 'source_' + kind, base + '/' + item.id + '/source' + qs, 200)).data;
    assert.equal(source.content, preview.content); assert.equal(source.file.id, file.id);
    source.pages.forEach((p, i) => { assert.equal(p.page, i + 1); assert.ok(source.content.slice(p.start, p.end).includes('SYNTHETIC')); });
    const original = (await h.client(0, 'original_' + kind, '/client/plugins/ai-itrade/trade-documents/' + item.recordId + qs, 200)).data;
    assert.equal(original.draft.text, source.content); assert.equal(original.file.id, file.id);
    const replay = (await create('replay_' + kind, body)).data; assert.equal(replay.id, item.id); assert.equal(replay.recordId, item.recordId); assert.equal(replay.idempotentReplay, true);
    const mapping = (await h.sql(`SELECT f.project_id AS file_project,p.id AS business_project,p.code,p.environment
      FROM ai_itrade_trade_pdf_import m JOIN file_asset f ON f.id=m.file_asset_id JOIN project_profile p ON p.id=m.project_id WHERE m.id=$1`, [item.id])).rows[0];
    assert.equal(mapping.file_project, 'ai-itrade'); assert.equal(mapping.business_project, h.projectId);
    assert.equal(mapping.code, mapping.file_project + '-' + mapping.environment);
  }
  assert.equal(Number((await h.sql('SELECT count(*)::int n FROM ai_knowledge_document')).rows[0].n), beforeKnowledge);
  pass('three-real-files-parser-pages-exact-original-trade-source-idempotency-and-trusted-project-map');
  const first = imports[0];
  await create('same_key_changed_input', { ...first.input, documentType: 'invoice' }, 409);
  await create('forged_text', { ...first.input, content: 'forged' }, 400);
  await create('wrong_checksum', { ...first.input, expectedChecksum: '0'.repeat(64), idempotencyKey: marker + '_checksum' }, 409);
  await create('cross_user_file', { ...first.input, idempotencyKey: marker + '_foreign' }, 403, 1);
  for (const actor of [1, 2, 4]) await h.client(actor, 'foreign_source_' + actor, base + '/' + first.item.id + '/source' + qs, [403, 404]);
  await h.client(0, 'missing_pdf', base + '/' + randomUUID() + qs, 404);
  const page = (await h.client(0, 'nonempty_page', base + qs + '&page=1&pageSize=1', 200)).data;
  assert.equal(page.pageSize, 1); assert.equal(page.items.length, 1); assert.ok(page.total >= 3);
  assert.equal((await h.client(0, 'empty_page', base + qs + '&page=100000&pageSize=1', 200)).data.items.length, 0);
  pass('anonymous-cross-enterprise-user-forged-body-checksum-conflict-and-real-pagination');
  stage = 'parser-rejections';
  for (const [kind, bytes] of [
    ['damaged', Buffer.from('%PDF-1.7\nnot a PDF\n%%EOF')], ['blank', await pdf([''])],
    ['encrypted', await pdf(['B17 protected synthetic document'], { userPassword: 'synthetic-only' })],
    ['overpages', await pdf(Array.from({ length: 21 }, (_, i) => 'Synthetic page ' + i))],
    ['overtext', await pdf(['SYNTHETIC '.repeat(700)])],
  ]) {
    const file = await upload(kind, bytes), body = input(file, 'contract', kind);
    const r = await create('reject_' + kind, body, 400); assert.ok(r.response.headers.get('x-aij-error-code'));
    assert.equal((await h.sql('SELECT id FROM ai_itrade_trade_pdf_import WHERE idempotency_key=$1', [body.idempotencyKey])).rowCount, 0);
  }
  pass('actual-damaged-encrypted-no-text-page-and-original-trade-text-limit-refusals');
  stage = 'audit-rollback';
  const fn = 'b17_pdf_' + randomUUID().replaceAll('-', ''), cid = h.invocation + '_pdf_audit_failure'; temporary = fn;
  await h.sql(`CREATE FUNCTION public.${fn}() RETURNS trigger LANGUAGE plpgsql AS $b17$ BEGIN
    IF NEW.module='ai-itrade-business' AND NEW.request_summary->>'correlationId'='${cid}'
      AND NEW.action='trade-document.create' THEN RAISE EXCEPTION 'B17 synthetic audit failure'; END IF; RETURN NEW; END; $b17$`);
  await h.sql(`CREATE TRIGGER ${fn} BEFORE INSERT ON public.audit_log FOR EACH ROW EXECUTE FUNCTION public.${fn}()`);
  const countBefore = (await h.sql('SELECT count(*)::int n FROM ai_itrade_trade_document')).rows[0].n;
  const rollback = { ...first.input, idempotencyKey: marker + '_rollback' }; await create('pdf_audit_failure', rollback, 503);
  assert.equal((await h.sql('SELECT count(*)::int n FROM ai_itrade_trade_document')).rows[0].n, countBefore);
  assert.equal((await h.sql('SELECT id FROM ai_itrade_trade_pdf_import WHERE idempotency_key=$1', [rollback.idempotencyKey])).rowCount, 0);
  await h.sql(`DROP TRIGGER ${fn} ON public.audit_log`); await h.sql(`DROP FUNCTION public.${fn}()`); temporary = null;
  pass('original-trade-and-pdf-metadata-same-transaction-audit-rollback');
  stage = 'relogin'; await h.login(0, true);
  for (const x of imports) assert.equal((await h.client(0, 'relogin_' + x.kind, base + '/' + x.item.id + '/source' + qs, 200)).data.content, x.item.content);
  const audits = (await h.sql("SELECT action,resource_id,request_summary->>'correlationId' cid FROM audit_log WHERE request_summary->>'correlationId'=ANY($1::text[])",
    [h.requests.filter(r => /^(create_|source_)/.test(r.name)).map(r => r.correlationId)])).rows;
  assert.ok(audits.length >= 6); pass('relogin-exact-sources-and-original-cid-audit');
  h.persist('B17-pdf-reference.json', { imports, marker, requests: h.requests });
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B17-pdf-http.json'), JSON.stringify({ status: 'PASS', checks, requests: h.requests, imports, audits, modelRequests: 0 }, null, 2));
  console.log(JSON.stringify({ status: 'PASS', checks: checks.length, requests: h.requests.length, imports: imports.map(x => ({ kind: x.kind, id: x.item.id, recordId: x.item.recordId })), modelRequests: 0 }));
} catch (error) {
  writeFileSync(resolve(h.root, '.artifacts/itrade-test/B17-pdf-http-failure.json'), JSON.stringify({ status: 'FAIL', stage, reason: error.message, checks, requests: h.requests, imports }, null, 2));
  console.error(JSON.stringify({ status: 'FAIL', stage, reason: error.message })); process.exitCode = 1;
} finally { if (temporary) { await h.sql(`DROP TRIGGER IF EXISTS ${temporary} ON public.audit_log`); await h.sql(`DROP FUNCTION IF EXISTS public.${temporary}()`); } }
