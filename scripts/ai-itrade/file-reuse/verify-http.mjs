import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { lstatSync, readFileSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assertHttpValues, assertSafeList, assertSafePayload } from './http-contract.mjs';
import { assertIdentity, identitySql } from './runner.mjs';

// Coordinator-only real acceptance. Import and a default invocation are inert.
// No service start, environment update, roles/grants, migrations or broad cleanup.
export async function verifyHttp({ requireFileAudit = false } = {}) {
  const { withTestDatabase } = await import('../test-database.mjs');
  const { root, paths, privateJson, assertPrivatePath } = await import('../test-config.mjs');
  const run = 'b4-files-' + randomUUID(), results = [], created = [];
  const forbidden = [root];
  let accounts, instanceId, rootToken, deniedToken, ownerCookie, otherCookie, lastStep = 'target';
  const hash = bytes => createHash('sha256').update(bytes).digest('hex');
  const bytes = Buffer.from('AI-iTrade B4/E pure synthetic text fixture\n' + run + '\n', 'utf8');
  const reportPath = resolve(root, '.local-data/ai-itrade/test/' + run + '.json');
  const uuidCorrelation = randomUUID();
  const correlation = step => step === 'uuid-owner-list' ? uuidCorrelation : run + '-' + step;
  const guarded = operation => withTestDatabase(async (client, identity, values, owner) => {
    assertIdentity(identity); assertHttpValues(values);
    assert.deepEqual((await client.query(identitySql)).rows[0], identity);
    if (instanceId) assert.equal(owner.instanceId, instanceId);
    return operation(client, values, owner);
  });
  async function request(step, path, expected, { method = 'GET', token, cookie, body, form, origin } = {}) {
    lastStep = step;
    // GET may write missing/corrupt state or denial audit; guard EVERY request.
    return guarded(async (_client, values) => {
      const headers = { origin: origin ?? values.WEB_URL, 'x-correlation-id': correlation(step),
        ...(token ? { authorization: 'Bearer ' + token } : {}), ...(cookie ? { cookie } : {}) };
      if (body !== undefined) headers['content-type'] = 'application/json';
      const response = await fetch(values.NEXT_PUBLIC_API_URL + path, { method, headers,
        ...(form ? { body: form } : body === undefined ? {} : { body: JSON.stringify(body) }),
        redirect: 'error', signal: AbortSignal.timeout(15000) });
      const data = Buffer.from(await response.arrayBuffer());
      const json = response.headers.get('content-type')?.includes('application/json') && data.length ? JSON.parse(data.toString('utf8')) : null;
      results.push({ step, method, status: response.status, expected, correlationId: correlation(step) });
      assert.equal(response.status, expected, step + ' status');
      assert.equal(response.headers.get('x-correlation-id'), correlation(step), 'Request correlation missing');
      assertSafePayload(json ?? data.toString('utf8'), forbidden);
      if ([401, 403, 404].includes(expected)) assert.equal(json?.success, false);
      return { response, bytes: data, data: json?.data };
    });
  }
  const loginClient = async (step, account) => {
    const result = await request(step, '/client/auth/login', 200, { method: 'POST', body: { email: account.email, password: account.password } });
    assert.equal(result.data.id, account.id);
    const cookie = result.response.headers.getSetCookie().find(value => value.startsWith('ai_itrade_test_client_session='));
    assert.ok(cookie, 'Expected isolated customer session cookie');
    const value = cookie.split(';')[0]; forbidden.push(value, value.slice(value.indexOf('=') + 1)); return value;
  };
  const loginAdmin = async (step, account) => {
    const result = await request(step, '/auth/login', 200, { method: 'POST', body: { username: account.username, password: account.password } });
    assert.ok(typeof result.data.accessToken === 'string' && result.data.accessToken.length > 20);
    forbidden.push(result.data.accessToken); return result.data.accessToken;
  };
  async function uploaded(step) {
    const form = new FormData(); form.append('file', new Blob([bytes], { type: 'text/plain' }), run + '-' + step + '.txt');
    const result = await request(step, '/client/files', 201, { method: 'POST', cookie: ownerCookie, form });
    assert.equal(result.data.checksum, hash(bytes)); assert.equal(result.data.size, bytes.length);
    assert.match(result.data.id, /^[a-f0-9-]{36}$/);
    created.push({ id: result.data.id, kind: step });
    await guarded(async client => {
      const { rows: [row] } = await client.query('SELECT project_id,owner_id,uploader_id,workspace_id,plugin_code,status,storage_type,object_key,checksum FROM public.file_asset WHERE id=$1', [result.data.id]);
      assert.equal(row.project_id, 'ai-itrade'); assert.equal(row.owner_id, accounts.clients[0].id);
      assert.equal(row.uploader_id, accounts.clients[0].id); assert.equal(row.workspace_id, null); assert.equal(row.plugin_code, null);
      assert.equal(row.status, 'active'); assert.equal(row.storage_type, 'local'); assert.equal(row.checksum, hash(bytes));
      assert.match(row.object_key, /^[a-f0-9-]{36}$/); forbidden.push(row.object_key);
    });
    return result.data.id;
  }
  function verifiedDownload(result) {
    assert.deepEqual(result.bytes, bytes); assert.equal(hash(result.bytes), hash(bytes));
    assert.equal(result.response.headers.get('content-type'), 'text/plain');
    assert.match(result.response.headers.get('content-disposition'), /^attachment;/);
    assert.equal(result.response.headers.get('cache-control'), 'private, no-store');
    assert.equal(result.response.headers.get('x-content-type-options'), 'nosniff');
  }
  try {
    await guarded(async (_client, values, owner) => {
      instanceId = owner.instanceId;
      accounts = JSON.parse(readFileSync(paths.credentials, 'utf8'));
      assert.equal(accounts.instanceId, instanceId); assert.equal(accounts.repository, root); assert.equal(accounts.database, 'ai_itrade_test');
      assert.equal(accounts.admins.length, 3); assert.equal(accounts.clients.length, 4);
      assert.equal(accounts.admins[0].superAdmin, true); assert.equal(accounts.admins[2].superAdmin, false);
      for (const a of accounts.clients) assert.match(a.email, /^itrade-client-[1-4]@example\.test$/);
      for (const a of [...accounts.admins, ...accounts.clients]) { assert.ok(a.password); forbidden.push(a.password); }
      for (const key of ['TEST_DATABASE_URL', 'JWT_SECRET', 'CLIENT_JWT_SECRET', 'CLIENT_AUTH_RATE_LIMIT_SECRET', 'CLIENT_AUTH_TOKEN_SECRET']) if (values[key]) forbidden.push(values[key]);
      forbidden.push(new URL(values.TEST_DATABASE_URL).password);
      assertPrivatePath(reportPath);
    });
    await request('anonymous-client', '/client/files', 401);
    await request('anonymous-admin', '/admin/files', 401);
    ownerCookie = await loginClient('client-login', accounts.clients[0]);
    otherCookie = await loginClient('other-login', accounts.clients[1]);
    rootToken = await loginAdmin('admin-login', accounts.admins[0]);
    deniedToken = await loginAdmin('ungranted-login', accounts.admins[2]);
    await request('ungranted-list', '/admin/files', 403, { token: deniedToken });
    const flatten = rows => rows.flatMap(row => [row, ...flatten(row.children ?? [])]);
    const menu = (await request('admin-menu', '/admin/menus/my', 200, { token: rootToken })).data;
    // mine() projects out parentId: membership in the root array proves top-level.
    assert.ok(menu.some(row => row.id === 'itrade-base-files' && row.path === '/auth/files'));
    assert.ok(!flatten((await request('ungranted-menu', '/admin/menus/my', 200, { token: deniedToken })).data).some(row => row.path === '/auth/files'));
    const id = await uploaded('upload');
    const mine = assertSafeList((await request('owner-list', '/client/files?page=1&pageSize=100', 200, { cookie: ownerCookie })).data);
    assert.ok(mine.items.some(row => row.id === id));
    const other = assertSafeList((await request('other-list', '/client/files?page=1&pageSize=100', 200, { cookie: otherCookie })).data);
    assert.ok(!other.items.some(row => row.id === id));
    verifiedDownload(await request('owner-download', '/client/files/' + id, 200, { cookie: ownerCookie }));
    await request('other-download', '/client/files/' + id, 404, { cookie: otherCookie });
    await request('anonymous-download', '/client/files/' + id, 401);
    await request('ungranted-download', '/admin/files/' + id, 403, { token: deniedToken });
    const adminList = assertSafeList((await request('admin-list', '/admin/files?page=1&pageSize=100', 200, { token: rootToken })).data);
    assert.ok(adminList.items.some(row => row.id === id && row.ownerId === accounts.clients[0].id));
    verifiedDownload(await request('admin-download', '/admin/files/' + id, 200, { token: rootToken }));

    // Explicit synthetic foreign-project metadata IN THE SAME guarded test DB.
    // No second project DB, forged session, copied identity or physical object.
    const foreignId = randomUUID(), foreignProject = 'b4-e-synthetic-' + randomUUID(), foreignKey = randomUUID();
    await guarded(async client => {
      await client.query('BEGIN');
      try {
        await client.query("SELECT pg_advisory_xact_lock(hashtext('ai-itrade-test-seed'))");
        await client.query('INSERT INTO public.file_asset (id,original_name,filename,mime_type,size,path,url,storage_type,object_key,checksum,project_id,workspace_id,plugin_code,owner_type,owner_id,uploader_id,status,updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,NULL,NULL,$12,$13,$13,$14,now())',
          [foreignId, run + '-foreign.txt', foreignKey + '.txt', 'text/plain', bytes.length, 'objects/' + foreignKey, '/api/client/files/' + foreignId, 'local', foreignKey, hash(bytes), foreignProject, 'user', accounts.clients[0].id, 'active']);
        await client.query('COMMIT');
      } catch (error) { await client.query('ROLLBACK'); throw error; }
    });
    created.push({ id: foreignId, kind: 'foreign-metadata-only' }); forbidden.push(foreignKey);
    await request('foreign-client', '/client/files/' + foreignId, 404, { cookie: ownerCookie });
    await request('foreign-admin', '/admin/files/' + foreignId, 404, { token: rootToken });
    for (const [step, path, auth] of [['foreign-owner-list', '/client/files', { cookie: ownerCookie }], ['foreign-admin-list', '/admin/files', { token: rootToken }]]) {
      const page = assertSafeList((await request(step, path + '?page=1&pageSize=100', 200, auth)).data);
      assert.ok(!page.items.some(row => row.id === foreignId));
    }
    await guarded(async client => { assert.equal((await client.query('SELECT status FROM public.file_asset WHERE id=$1 AND project_id=$2', [foreignId, foreignProject])).rows[0].status, 'active'); });

    const missingId = await uploaded('upload-missing');
    // Remove only THIS run's just-uploaded object after identity + row ownership,
    // exact path, symlink, regular-file, byte and checksum checks. No directory scan.
    await guarded(async (client, values) => {
      await client.query('BEGIN');
      try {
        const { rows: [row] } = await client.query('SELECT object_key,path,checksum FROM public.file_asset WHERE id=$1 AND project_id=$2 AND owner_id=$3 AND uploader_id=$3 AND original_name=$4 AND workspace_id IS NULL AND plugin_code IS NULL AND storage_type=$5 AND status=$6 AND deleted_at IS NULL FOR UPDATE',
          [missingId, 'ai-itrade', accounts.clients[0].id, run + '-upload-missing.txt', 'local', 'active']);
        assert.ok(row); assert.match(row.object_key, /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/);
        assert.equal(row.path, 'objects/' + row.object_key); assert.equal(row.checksum, hash(bytes));
        const target = resolve(root, values.LOCAL_STORAGE_ROOT, 'objects', row.object_key);
        assertPrivatePath(target); const stat = lstatSync(target);
        assert.ok(stat.isFile() && !stat.isSymbolicLink()); assert.equal(stat.nlink, 1);
        assert.deepEqual(readFileSync(target), bytes); unlinkSync(target);
        await client.query('COMMIT');
      } catch (error) { await client.query('ROLLBACK'); throw error; }
    });
    await request('missing-client', '/client/files/' + missingId, 404, { cookie: ownerCookie });
    await request('missing-admin', '/admin/files/' + missingId, 404, { token: rootToken });
    await guarded(async client => { assert.equal((await client.query('SELECT status FROM public.file_asset WHERE id=$1 AND project_id=$2', [missingId, 'ai-itrade'])).rows[0].status, 'missing'); });

    if (requireFileAudit) {
      const bad = new FormData(); bad.append('file', new Blob([bytes], { type: 'application/octet-stream' }), run + '-invalid.txt');
      await request('invalid-upload', '/client/files', 400, { method: 'POST', cookie: ownerCookie, form: bad });
      const cross = new FormData(); cross.append('file', new Blob([bytes], { type: 'text/plain' }), run + '-origin.txt');
      await request('origin-upload', '/client/files', 403, { method: 'POST', cookie: ownerCookie, form: cross, origin: 'https://outside.invalid' });
      await request('uuid-owner-list', '/client/files', 200, { cookie: ownerCookie });
      const events = [
        ['upload', 'upload', 'success', 'client', accounts.clients[0].id],
        ['owner-list', 'list', 'success', 'client', accounts.clients[0].id],
        ['owner-download', 'download', 'success', 'client', accounts.clients[0].id],
        ['other-download', 'download', 'failed', 'client', accounts.clients[1].id],
        ['admin-list', 'list', 'success', 'admin', accounts.admins[0].id],
        ['admin-download', 'download', 'success', 'admin', accounts.admins[0].id],
        ['foreign-client', 'download', 'failed', 'client', accounts.clients[0].id],
        ['missing-client', 'download', 'failed', 'client', accounts.clients[0].id],
        ['invalid-upload', 'upload', 'failed', 'client', accounts.clients[0].id],
        ['origin-upload', 'upload', 'failed', 'client', accounts.clients[0].id],
        ['uuid-owner-list', 'list', 'success', 'client', accounts.clients[0].id],
      ];
      for (const [step, action, status, actorKind, actorId] of events) {
        const audit = (await request('file-audit-' + step, '/admin/logs?correlationId=' + correlation(step), 200, { token: rootToken })).data;
        const event = audit.items.find(row => row.module === 'files' && row.action === action && row.status === status);
        assert.ok(event, 'Missing file event for ' + step);
        assert.equal(event.resourceType, 'client_file');
        assert.equal(event.requestSummary.correlationId, '[REDACTED]');
        if (event.resourceId !== null) assert.equal(event.resourceId, '[REDACTED]');
        assertSafePayload(audit, forbidden);
        await guarded(async client => {
          const { rows } = await client.query("SELECT user_id,method,path,request_summary FROM public.audit_log WHERE module='files' AND action=$1 AND status=$2 AND (request_summary->>'correlationId'=$3 OR request_summary->>'correlationIdHash'=$4)", [action, status, correlation(step), hash(correlation(step))]);
          assert.equal(rows.length, 1); const row = rows[0];
          assert.equal(row.user_id, actorKind === 'admin' ? actorId : null);
          assert.equal(row.request_summary.actorId, actorId); assert.equal(row.request_summary.actorKind, actorKind);
          assert.equal(row.request_summary.projectId, 'ai-itrade'); assert.equal(row.request_summary.path, row.path);
          assert.equal(row.request_summary.method, row.method);
          if (step === 'uuid-owner-list') { assert.equal(row.request_summary.correlationId, uuidCorrelation); assert.equal(Object.hasOwn(row.request_summary, 'correlationIdHash'), false); }
          else { assert.equal(row.request_summary.correlationId, 'unavailable'); assert.equal(row.request_summary.correlationIdHash, hash(correlation(step))); }
          assert.ok(Object.keys(row.request_summary).every(key => ['correlationId', 'correlationIdHash', 'projectId', 'actorKind', 'actorId', 'method', 'path', 'httpStatus'].includes(key)));
        });
      }
    }
    for (const [step, module, action, status] of [['client-login', 'client-auth', 'login', 'success'], ['admin-login', 'auth', 'login', 'success'], ['ungranted-list', 'rbac', 'permission_denied', 'failed']]) {
      const audit = (await request('audit-' + step, '/admin/logs?correlationId=' + correlation(step), 200, { token: rootToken })).data;
      assert.ok(audit.items.some(row => row.module === module && row.action === action && row.status === status));
      for (const row of audit.items) { assert.equal(row.redacted, true); assert.equal(row.requestSummary.correlationId, '[REDACTED]'); }
      assertSafePayload(audit, forbidden);
    }
    const report = { status: 'PASS', run, results, created, byteHash: hash(bytes), syntheticOnly: true,
      roleGrantsAdded: 0, fileOperationAudit: requireFileAudit ? 'VERIFIED_SUCCESS_FAILURE_UUID_AND_OPAQUE_CORRELATION' : 'NOT_CHECKED_BY_THIS_MODE',
      retained: 'Own uploaded active object, own missing row and own foreign metadata retained for local review; no bulk cleanup' };
    await guarded(async () => privateJson(reportPath, report, true));
    return { status: 'PASS', checks: results.length, syntheticOnly: true, fileOperationAudit: report.fileOperationAudit };
  } catch (error) {
    // No raw error, response, credentials, absolute path or object key in output.
    // Persist partial own IDs so root can inspect failures without sweeping data.
    try { await guarded(async () => privateJson(reportPath, { status: 'FAIL', run, lastStep, results, created, errorType: error.name }, true)); }
    catch { /* Guard failure must not trigger unguarded evidence writes. */ }
    throw new Error('FILE_HTTP_REJECTED_AT_' + lastStep);
  }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  if (process.argv.length === 2) console.log(JSON.stringify({ status: 'PREPARED_ONLY', execute: 'node scripts/ai-itrade/file-reuse/verify-http.mjs --execute', coordinatorOnly: true }));
  else if ((process.argv.length === 3 || process.argv.length === 4 && process.argv[3] === '--file-audit') && process.argv[2] === '--execute') {
    try { console.log(JSON.stringify(await verifyHttp({ requireFileAudit: process.argv[3] === '--file-audit' }))); }
    catch { console.error(JSON.stringify({ status: 'REJECTED', reason: 'FILE_HTTP_REJECTED' })); process.exitCode = 1; }
  } else { console.error(JSON.stringify({ status: 'REJECTED', reason: 'FILE_HTTP_ARGUMENTS' })); process.exitCode = 1; }
}
