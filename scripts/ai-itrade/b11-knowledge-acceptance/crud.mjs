import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { BASE, GENERIC, TOPICS, assertLocations, assertSearch, queryString } from './plan.mjs';

export async function runCrud(c) {
  const { r, documents, report } = c, { h } = r, { enterpriseA: a, enterpriseB: b, forgedEnterprise } = r.scope;
  const qs = queryString(a), marker = r.marker;
  c.marker = marker; c.primaryId = null;
  const call = async (member, label, path, expected, options) => {
    c.stage = label; const name = c.name(label);
    try { return await h.client(member, name, path, expected, options); }
    catch (error) {
      // Original helper also asserts private/no-store. A missing controller can fail that assertion
      // before returning its 404; still classify it as unconnected, never as a passing denial.
      if (h.requests.at(-1)?.name === name && h.requests.at(-1)?.status === 404
        && /^(versions_probe|old_source_version|import_|question_submit_|refresh_)/.test(label)) {
        report.notConnected.push(path.split('?')[0]); throw Object.assign(new Error(), { code: 'NOT_CONNECTED' });
      }
      throw error;
    }
  };
  c.call = call;
  const post = (member, label, path, body, expected = 201) => call(member, label, path, expected, { method: 'POST', body });
  const remember = async (document, content, correlationId, revision = 1) => {
    assert.equal(document.content, content); assert.equal(document.status, 'active');
    assert.equal(document.workspaceId, r.scope.workspaceA); assert.ok(!documents.has(document.id));
    documents.set(document.id, document); report.sourceIds = [...documents.keys()];
    await r.assertDocument(document, revision); await r.assertOwnerAudit(document.id, correlationId);
    return document;
  };
  // Only original fixture sessions; the original helper owns login caching, Origin and CID.
  for (const member of [1, 0, 2, 4]) { c.stage = 'session_' + member; await h.login(member); }
  let ready;
  try { ready = await h.anonymous(c.name('anonymous_list'), BASE + '/documents' + qs, [401, 404]); }
  catch (error) {
    if (h.requests.at(-1)?.status !== 404) throw error;
    report.notConnected.push('enterprise-knowledge documents controller'); throw Object.assign(new Error(), { code: 'NOT_CONNECTED' });
  }
  if (ready.response.status === 404) {
    report.notConnected.push('enterprise-knowledge documents controller');
    throw Object.assign(new Error(), { code: 'NOT_CONNECTED' });
  }
  c.pass('anonymous_list_401');
  const combined = `纯合成资料 ${marker}。\n` + TOPICS.map(t => `${t.name} ${t.terms}：${t.text}`).join('\n');
  const created = await post(1, 'create_paste', BASE + '/documents', {
    enterpriseId: a, documentCode: marker + '.paste', title: 'B11纯合成三主题资料', content: combined });
  let primary = await remember(created.data, combined, created.correlationId); c.primaryId = primary.id;
  const original = { ...primary };
  const read = (await call(1, 'read_created', BASE + '/documents/' + primary.id + qs, 200)).data;
  assert.deepEqual(read, primary);
  const revisedContent = combined + '\n版本二：仅为本次验收修订。';
  const saved = await call(1, 'save_cas', BASE + '/documents/' + primary.id, 200, { method: 'PATCH', body: {
    enterpriseId: a, expectedUpdatedAt: primary.updatedAt, title: 'B11纯合成三主题资料第二版', content: revisedContent } });
  primary = saved.data; assert.equal(primary.content, revisedContent); assert.ok(Date.parse(primary.updatedAt) > Date.parse(original.updatedAt));
  documents.set(primary.id, primary); await r.assertDocument(primary, 2); await r.assertOwnerAudit(primary.id, saved.correlationId);
  await call(1, 'stale_write_409', BASE + '/documents/' + primary.id, 409, { method: 'PATCH', body: {
    enterpriseId: a, expectedUpdatedAt: original.updatedAt, title: '不得保存的旧版本' } });
  await r.assertDocument(primary, 2); c.pass('create_read_cas_monotonic_revision_conflict');

  // Root-frozen historical routes. A 404 on this existing, owned document is NOT a pass.
  const versions = await call(1, 'versions_probe', BASE + '/documents/' + primary.id + '/versions'
    + queryString(a, { page: '1', pageSize: '100' }), [200, 404]);
  if (versions.response.status === 404) report.notConnected.push('GET documents/:id/versions');
  else {
    assert.equal(versions.data.total, 2); assert.equal(versions.data.page, 1); assert.equal(versions.data.pageSize, 100);
    assert.deepEqual(versions.data.items.map(v => v.revision), [2, 1]);
    assert.equal(versions.data.items[1].content, original.content); assert.equal(versions.data.items[0].content, primary.content);
    c.pass('original_owner_immutable_history_list');
  }
  const old = await call(1, 'old_source_version', BASE + '/documents/' + primary.id + '/versions/1' + qs, [200, 404]);
  if (old.response.status === 404) report.notConnected.push('GET documents/:id/versions/:revision');
  else {
    assert.equal(old.data.documentId, primary.id); assert.equal(old.data.revision, 1); assert.equal(old.data.content, original.content);
    assert.equal(old.data.actorMemberId, h.actor(1).id); c.pass('old_original_text_reread');
  }
  if (versions.response.status === 200 && old.response.status === 200) {
    for (const member of [0, 2, 4]) {
      await call(member, 'private_versions_denied', BASE + '/documents/' + primary.id + '/versions'
        + queryString(a, { page: '1', pageSize: '100' }), [403, 404]);
      await call(member, 'private_old_version_denied', BASE + '/documents/' + primary.id + '/versions/1' + qs, [403, 404]);
    }
    c.pass('private_history_author_permission_denials');
  }

  if (typeof FormData !== 'function' || typeof Blob !== 'function') report.notConnected.push('original harness FormData runtime');
  else {
    const files = [
      { extension: 'txt', type: 'text/plain', raw: `${marker} ${TOPICS[0].terms} ${TOPICS[0].text}` },
      { extension: 'md', type: 'text/markdown', raw: `# 纯合成海外市场\n${marker} ${TOPICS[1].terms} ${TOPICS[1].text}` },
      { extension: 'csv', type: 'text/csv', raw: `topic,note\n贸易经营,${marker} ${TOPICS[2].terms} ${TOPICS[2].text}\n` },
    ];
    for (const file of files) {
      const form = new FormData(); form.set('enterpriseId', a); form.set('documentCode', marker + '.' + file.extension);
      form.set('title', 'B11纯合成导入 ' + file.extension); form.set('file', new Blob([file.raw], { type: file.type }), 'b11-synthetic.' + file.extension);
      const imported = await call(1, 'import_' + file.extension, BASE + '/documents/import', [201, 404], { method: 'POST', body: form });
      if (imported.response.status === 404) { report.notConnected.push('POST documents/import'); break; }
      const content = file.extension === 'csv' ? r.parseCsv(file.raw) : file.raw.trim();
      await remember(imported.data, content, imported.correlationId);
      assert.equal(imported.data.sourceFilename, 'b11-synthetic.' + file.extension);
      assert.equal(imported.data.sourceChecksum, createHash('sha256').update(file.raw).digest('hex'));
      c.pass('original_parser_' + file.extension + '_import');
    }
  }
  const list = (await call(1, 'own_documents', BASE + '/documents' + queryString(a, { page: '1', pageSize: '100', status: 'all' }), 200)).data;
  for (const id of documents.keys()) assert.ok(list.items.some(d => d.id === id));
  c.pass('created_sources_present_in_own_list');

  for (const topic of TOPICS) {
    // Exactly two real keywords: original minimumMatchedTerms=2 prevents older
    // same-author synthetic samples matching only the common topic keyword.
    const query = `${marker} ${topic.code}`;
    const result = (await post(1, 'query_' + topic.code, BASE + '/query', { enterpriseId: a, query })).data;
    assertSearch(result, documents);
    for (const citation of result.citations) {
      const doc = documents.get(citation.documentId);
      const source = (await call(1, 'source_' + topic.code, BASE + '/documents/' + doc.id + '/source'
        + queryString(a, { expectedUpdatedAt: doc.updatedAt, query }), 200)).data;
      assert.equal(source.sourceState, 'CURRENT'); assert.equal(source.updatedAt, doc.updatedAt);
      assert.equal(source.documentId, doc.id); assertLocations(source, doc.content);
      assert.equal(source.excerpt, citation.excerpt); assert.deepEqual(source.locations, citation.locations);
      assert.equal(source.checksum, createHash('sha256').update(doc.content).digest('hex'));
    }
    c.pass('lexical_' + topic.code + '_and_exact_original_locations');
  }
  await call(1, 'stale_source_409', BASE + '/documents/' + primary.id + '/source'
    + queryString(a, { expectedUpdatedAt: original.updatedAt, query: `${marker} compliance checklist` }), 409);
  const empty = (await post(1, 'empty_query', BASE + '/query', { enterpriseId: a, query: 'unfindablezebra nonexistentomega' })).data;
  assert.equal(empty.result, 'REFUSED'); assert.equal(empty.refusalCode, 'INSUFFICIENT_EVIDENCE'); assert.deepEqual(empty.citations, []);

  for (const member of [0, 2, 4]) {
    const enterpriseId = member === 4 ? b : a;
    const peerList = await call(member, 'peer_list_private', BASE + '/documents' + queryString(enterpriseId), member === 2 ? 403 : 200);
    if (member !== 2) assert.ok(peerList.data.items.every(doc => !documents.has(doc.id)));
    // Query-only Auser has no manage permission; admin has no implicit access to operator-private rows.
    await call(member, 'peer_read_denied', BASE + '/documents/' + primary.id + queryString(enterpriseId), member === 2 ? 403 : [403, 404]);
    await call(member, 'peer_source_denied', BASE + '/documents/' + primary.id + '/source'
      + queryString(enterpriseId, { expectedUpdatedAt: primary.updatedAt, query: `${marker} compliance checklist` }), [403, 404]);
    const peer = (await post(member, 'peer_query_private', BASE + '/query', { enterpriseId, query: `${marker} compliance checklist` })).data;
    assert.equal(peer.result, 'REFUSED'); assert.deepEqual(peer.citations, []);
  }
  await call(2, 'user_manage_denied', BASE + '/documents', 403, { method: 'POST', body: {
    enterpriseId: a, documentCode: marker + '.denied', title: '禁止创建', content: '纯合成禁止创建' } });
  await call(2, 'user_update_denied', BASE + '/documents/' + primary.id, 403, { method: 'PATCH', body: {
    enterpriseId: a, expectedUpdatedAt: primary.updatedAt, title: '禁止更新' } });
  await call(0, 'admin_private_update_denied', BASE + '/documents/' + primary.id, [403, 404], { method: 'PATCH', body: {
    enterpriseId: a, expectedUpdatedAt: primary.updatedAt, title: '管理员不能读取运营私有资料' } });
  for (const [member, enterpriseId] of [[4, a], [1, b], [1, forgedEnterprise]]) {
    await call(member, 'enterprise_list_denied', BASE + '/documents' + queryString(enterpriseId), 403);
    await post(member, 'enterprise_query_denied', BASE + '/query', { enterpriseId, query: `${marker} compliance checklist` }, 403);
  }
  await post(1, 'invalid_enterprise', BASE + '/query', { enterpriseId: '../invalid', query: 'compliance checklist' }, 400);
  await post(1, 'client_workspace_forged', BASE + '/query', { enterpriseId: a, workspaceId: r.scope.workspaceA, query: 'compliance checklist' }, 400);
  await h.anonymous(c.name('anonymous_source'), BASE + '/documents/' + primary.id + '/source'
    + queryString(a, { expectedUpdatedAt: primary.updatedAt, query: `${marker} compliance checklist` }), 401);
  c.pass('anonymous_enterprise_author_and_original_permission_denials');

  for (const member of [0, 1]) {
    const headers = { 'x-aij-workspace-id': r.scope.workspaceA };
    const genericList = (await call(member, 'generic_list_private_fence', GENERIC + '/documents?page=1&pageSize=100&status=all', 200, { headers })).data;
    assert.equal(genericList.total, await r.genericCount());
    assert.ok(genericList.items.every(doc => !documents.has(doc.id)));
    const genericSearch = (await call(member, 'generic_query_private_fence', GENERIC + '/query', 200,
      { method: 'POST', headers, body: { query: `${marker} compliance checklist` } })).data;
    assert.equal(genericSearch.result, 'REFUSED'); assert.deepEqual(genericSearch.citations, []);
    await call(member, 'generic_update_private_fence', GENERIC + '/documents/' + primary.id, 404,
      { method: 'PATCH', headers, body: { expectedUpdatedAt: primary.updatedAt, title: '不得经通用路由更改' } });
  }
  await r.assertDocument(primary, 2);
  await r.assertAbsentCode(marker + '.denied');
  c.pass('generic_list_search_update_exclude_application_private_rows');
  // No questions POST at all without --questions. The default still verifies safe source deactivation.
  if (!c.questionsRequested) {
    const disposable = await post(1, 'create_disposable', BASE + '/documents', { enterpriseId: a, documentCode: marker + '.inactive',
      title: 'B11仅本次新建的停用样例', content: `${marker} disposable lifecycle` });
    const doc = await remember(disposable.data, `${marker} disposable lifecycle`, disposable.correlationId);
    const inactive = (await call(1, 'inactive_own_new_source', BASE + '/documents/' + doc.id, 200, { method: 'PATCH', body: {
      enterpriseId: a, expectedUpdatedAt: doc.updatedAt, status: 'inactive' } })).data;
    documents.set(doc.id, inactive); await r.assertDocument(inactive, 2);
    await call(1, 'inactive_source_denied', BASE + '/documents/' + doc.id + '/source'
      + queryString(a, { expectedUpdatedAt: doc.updatedAt, query: `${marker} disposable lifecycle` }), 404);
    c.pass('only_new_synthetic_source_deactivated');
  }
}
