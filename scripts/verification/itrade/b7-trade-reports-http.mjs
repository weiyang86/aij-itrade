// B7-E candidate: real HTTP/PG acceptance, executed exclusively by the coordinator.
// Import and invocation without exactly --execute never load local configuration.
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const contractSourceSha = '28c988e1a7a09ee2f16b4b720f507a6a92b2fb78';
const hash = value => createHash('sha256').update(value).digest('hex');
const canonical = value => Array.isArray(value) ? value.map(canonical)
  : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])])) : value;
const jsonHash = value => hash(JSON.stringify(canonical(value)));

async function execute() {
  const localRoot = fileURLToPath(new URL('../../../', import.meta.url));
  const artifact = resolve(localRoot, '.artifacts/itrade-test/B7-trade-reports-http.json');
  const run = 'b7-report-' + randomUUID(), checks = [], requests = [], documents = [], reports = [], temporaryObjects = [];
  let stage = 'preflight', status = 'FAIL', sourceSha = null, dirty = null, loginCount = 0;
  // Never persist raw exceptions, response bodies, credentials, cookies or SQL parameters.
  function check(name, pass, actual = {}) {
    checks.push({ name, pass: Boolean(pass), actual: Boolean(pass), ...actual });
    if (!pass) { stage = name; throw new Error('B7_CHECK_FAILED'); }
  }
  function git(args) {
    return execFileSync('git', args, { cwd: localRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  }
  try {
    sourceSha = git(['rev-parse', 'HEAD']);
    dirty = git(['status', '--porcelain']).length > 0;
    // All project imports, including pg/Prisma dependencies, are behind the execution gate.
    const { root, profile, paths, loadTestState, assertPrivatePath } = await import('../../ai-itrade/test-config.mjs');
    const { withTestDatabase } = await import('../../ai-itrade/test-database.mjs');
    const { enterpriseAccountsPath } = await import('../../ai-itrade/enterprise-fixtures/main.mjs');
    const { buildFixture, provenance } = await import('../../ai-itrade/enterprise-fixtures/fixtures.mjs');
    check('fixed-test-target', profile.port === 55440 && profile.database === 'ai_itrade_test' && profile.user === 'ai_itrade_test');
    const { owner, values } = loadTestState();
    await withTestDatabase(async () => {});
    // readSyntheticCredentials creates credentials when absent: refuse first, never seed.
    for (const path of [paths.credentials, enterpriseAccountsPath]) {
      assertPrivatePath(path);
      check('existing-private-ignored-credentials', existsSync(path));
      const stat = lstatSync(path);
      check('private-regular-credentials', stat.isFile() && !stat.isSymbolicLink() && (stat.mode & 0o077) === 0);
      execFileSync('git', ['check-ignore', '--quiet', path], { cwd: root, stdio: 'ignore' });
    }
    const { readSyntheticCredentials } = await import('../../ai-itrade/test-seed.mjs');
    const base = readSyntheticCredentials(), extra = JSON.parse(readFileSync(enterpriseAccountsPath, 'utf8'));
    check('existing-synthetic-namespace', base.instanceId === owner.instanceId && extra.instanceId === owner.instanceId
      && extra.repository === root && extra.database === profile.database && extra.projectId === base.projectId
      && jsonHash(extra.workspaceIds) === jsonHash(base.workspaceIds) && jsonHash(extra.provenance) === jsonHash(provenance));
    const fixture = buildFixture(base, extra), accounts = [...base.clients.slice(0, 3), ...extra.clients];
    const liveMembershipIds = new Map();
    const [a, b] = fixture.enterprises, cookies = [];
    const api = new URL(values.NEXT_PUBLIC_API_URL), web = new URL(values.WEB_URL);
    check('fixed-local-http-targets', api.href === 'http://127.0.0.1:4776/api' && web.href === 'http://127.0.0.1:4775/');
    const path = '/client/plugins/ai-itrade/trade-documents';
    const query = enterpriseId => '?enterpriseId=' + encodeURIComponent(enterpriseId);
    const reportPath = doc => path + '/' + doc.id + '/reports';
    const listPath = doc => reportPath(doc) + query(doc.enterpriseId);
    const readPath = (doc, report, enterpriseId = doc.enterpriseId) => reportPath(doc) + '/' + report.id + query(enterpriseId);
    const exportPath = (doc, report) => reportPath(doc) + '/' + report.id + '/export' + query(doc.enterpriseId);
    const headers = i => ({ cookie: cookies[i] });
    const sql = (text, params = []) => withTestDatabase(db => db.query(text, params));
    // Even statements inside a rollback-only transaction receive a fresh ownership/identity fence.
    const fencedQuery = async (db, text, params = []) => { await withTestDatabase(async () => {}); return db.query(text, params); };

    async function request(name, target, expected, options = {}, meta = {}) {
      stage = name;
      await withTestDatabase(async () => {}); // GET can write audit: fence every HTTP request.
      const correlationId = run + '-' + name;
      check('unique-cid-' + name, !requests.some(row => row.correlationId === correlationId) && correlationId.length <= 128);
      const row = { name, correlationId, method: options.method ?? 'GET', expected, actual: null, ...meta };
      requests.push(row);
      const response = await fetch(api.href + target, { ...options, redirect: 'error', headers: {
        Origin: values.WEB_URL, 'content-type': 'application/json', 'x-correlation-id': correlationId, ...options.headers,
      }, signal: AbortSignal.timeout(20000) });
      row.actual = response.status;
      check('http-' + name, response.status === expected, { expected, actual: response.status, correlationId });
      check('cid-' + name, response.headers.get('x-correlation-id') === correlationId, { correlationId });
      if (target.startsWith(path)) check('private-' + name, /private.*no-store/.test(response.headers.get('cache-control') ?? ''));
      const bytes = Buffer.from(await response.arrayBuffer());
      row.responseHash = hash(bytes); row.responseBytes = bytes.length;
      if (meta.download && expected === 200) return { response, bytes };
      check('json-envelope-' + name, /^application\/json(?:;|$)/i.test(response.headers.get('content-type') ?? ''));
      const body = JSON.parse(bytes.toString('utf8'));
      if (expected >= 400) {
        check('safe-error-' + name, body.data === null && body.error?.correlationId === correlationId);
        check('no-download-' + name, response.headers.get('content-disposition') === null
          && !Object.hasOwn(body, 'snapshot') && !Object.hasOwn(body, 'bytes'));
      }
      return { response, data: body.data, body };
    }
    async function login(i, label) {
      check('login-budget', ++loginCount <= 6, { actual: loginCount, expectedMaximum: 6 });
      const result = await request('login-' + label, '/client/auth/login', 200, {
        method: 'POST', body: JSON.stringify({ email: accounts[i].email, password: accounts[i].password }),
      }, { auditModule: 'client-auth', auditAction: 'login' });
      const cookie = result.response.headers.get('set-cookie')?.split(';')[0];
      check('session-issued-' + label, Boolean(cookie)); cookies[i] = cookie;
    }
    const draft = (name, revision) => ({ documentType: 'contract', text: run + '-' + name + '-revision-' + revision,
      fields: [{ id: 'amount', label: '人工金额', value: String(100 * revision) + ' USD', provenance: 'manual' }] });
    async function createDocument(i, enterprise, name) {
      const input = { enterpriseId: enterprise.id, sourceMode: 'text', draft: draft(name, 1), step: 2 };
      const data = (await request(name, path, 201, { method: 'POST', headers: headers(i), body: JSON.stringify(input) },
        { auditAction: 'trade-document.create', memberId: accounts[i].id, enterpriseId: enterprise.id })).data;
      documents.push({ id: data.id, enterpriseId: data.enterpriseId, ownerMemberId: data.ownerMemberId });
      check(name + '-server-scope', data.enterpriseId === enterprise.id && data.ownerMemberId === accounts[i].id
        && data.synthetic === true && data.revision === 1 && data.sourceMode === 'text' && data.file === null
        && jsonHash(data.draft) === jsonHash(input.draft), { recordId: data.id });
      return data;
    }
    async function save(i, doc, revision, name, expected = 201, extraBody = {}) {
      const result = await request(name, reportPath(doc), expected, { method: 'POST', headers: headers(i),
        body: JSON.stringify({ enterpriseId: doc.enterpriseId, sourceRevision: revision, ...extraBody }) },
      { auditAction: 'trade-document.report-create', memberId: accounts[i].id, enterpriseId: doc.enterpriseId, recordId: doc.id });
      if (expected === 201) {
        const r = result.data;
        check(name + '-server-snapshot', r.recordId === doc.id && r.enterpriseId === doc.enterpriseId && r.sourceRevision === revision
          && r.synthetic === true && r.format === 'json' && r.formatVersion === 1 && r.snapshot.enterprise.id === doc.enterpriseId
          && r.title === '人工复核报告 / 未进行AI识别或风险分析' && r.snapshot.title === r.title
          && r.snapshot.enterprise.synthetic === true && r.snapshot.source.recordId === doc.id
          && r.snapshot.source.sourceRevision === revision && r.snapshot.source.sourceMode === 'text'
          && r.snapshot.source.originalFile === null && r.snapshot.createdBy === r.createdBy && r.snapshot.createdAt === r.createdAt,
        { reportId: r.id, recordId: doc.id, sourceRevision: r.sourceRevision, snapshotHash: jsonHash(r.snapshot) });
        if (!reports.some(row => row.id === r.id)) reports.push({ id: r.id, recordId: doc.id, sourceRevision: revision, snapshotHash: jsonHash(r.snapshot) });
      }
      return result.data;
    }
    const meta = (i, doc, action) => ({ auditAction: 'trade-document.report-' + action, memberId: accounts[i].id,
      enterpriseId: doc.enterpriseId, recordId: doc.id });
    async function read(i, doc, report, name, expected = 200) {
      return (await request(name, readPath(doc, report), expected, { headers: headers(i) }, meta(i, doc, 'read'))).data;
    }
    async function download(i, doc, report, name, expected = 200) {
      const result = await request(name, exportPath(doc, report), expected, { headers: headers(i) }, { ...meta(i, doc, 'export'), download: true });
      if (expected === 200) {
        const expectedBytes = Buffer.from(JSON.stringify(report, null, 2) + '\n', 'utf8');
        check(name + '-real-json-bytes', result.bytes.equals(expectedBytes), { reportId: report.id,
          expectedHash: hash(expectedBytes), actualHash: hash(result.bytes), actualBytes: result.bytes.length });
        check(name + '-mime-filename', result.response.headers.get('content-type') === 'application/json'
          && result.response.headers.get('content-disposition') === 'attachment; filename="trade-review-' + report.id + '.json"'
          && result.response.headers.get('content-length') === String(result.bytes.length)
          && result.response.headers.get('x-content-type-options') === 'nosniff');
        check(name + '-parsed-snapshot', jsonHash(JSON.parse(result.bytes.toString('utf8'))) === jsonHash(report));
      } else {
        const errorBytes = JSON.stringify(result.body);
        check(name + '-no-business-bytes', !errorBytes.includes(report.snapshot.source.draft.text)
          && !errorBytes.includes(JSON.stringify(report.snapshot)) && !errorBytes.includes('"originalFile"'));
      }
      return result;
    }

    // Verify fixture identities and live status before any login or temporary authorization mutation.
    for (const enterprise of [a, b]) {
      const { rows } = await sql('SELECT id,project_id,workspace_id,synthetic,status FROM ai_itrade_enterprise WHERE id=$1', [enterprise.id]);
      check('synthetic-enterprise-' + enterprise.id, rows.length === 1 && rows[0].project_id === base.projectId
        && rows[0].workspace_id === enterprise.workspaceId && rows[0].synthetic === true && rows[0].status === 'active', { enterpriseId: enterprise.id });
    }
    for (const i of [0, 1, 2, 4, 5]) {
      const { rows } = await sql('SELECT id,username,email,status,deleted_at,email_verified_at FROM member_user WHERE id=$1', [accounts[i].id]);
      check('existing-synthetic-member-' + i, rows.length === 1 && rows[0].username === accounts[i].username
        && rows[0].email === accounts[i].email && rows[0].status === 'active' && rows[0].deleted_at === null && rows[0].email_verified_at !== null,
      { memberId: accounts[i].id });
    }
    // One pre-existing admin holds explicit membership in A and B: five logins + one relogin.
    const contexts = [{ i: 0, enterprise: a, name: 'a-admin' }, { i: 1, enterprise: a, name: 'a-operator' },
      { i: 2, enterprise: a, name: 'a-user' }, { i: 0, enterprise: b, name: 'b-admin' },
      { i: 4, enterprise: b, name: 'b-operator' }, { i: 5, enterprise: b, name: 'b-user' }];
    for (const context of contexts) {
      const membership = fixture.memberships.find(row => row.memberId === accounts[context.i].id && row.workspaceId === context.enterprise.workspaceId);
      const { rows } = await sql('SELECT id,workspace_id,member_id,role_id,status,deleted_at,disabled_at,removed_at FROM client_workspace_membership WHERE member_id=$1 AND workspace_id=$2', [membership.memberId, membership.workspaceId]);
      check('live-fixture-membership-' + context.name, rows.length === 1 && rows[0].workspace_id === membership.workspaceId
        && rows[0].member_id === membership.memberId && rows[0].role_id === membership.roleId && rows[0].status === 'active'
        && rows[0].deleted_at === null && rows[0].disabled_at === null && rows[0].removed_at === null, { membershipId: rows[0]?.id });
      liveMembershipIds.set(membership.memberId + ':' + membership.workspaceId, rows[0].id);
    }
    for (const i of [0, 1, 2, 4, 5]) await login(i, String(i));
    for (const context of contexts) {
      const doc = await createDocument(context.i, context.enterprise, 'doc-' + context.name);
      const report = await save(context.i, doc, 1, 'save-' + context.name);
      check('manual-source-' + context.name, jsonHash(report.snapshot.source.draft) === jsonHash(doc.draft)
        && report.snapshot.source.versionActorMemberId === accounts[context.i].id && report.createdBy === accounts[context.i].id);
      check('detail-' + context.name, jsonHash(await read(context.i, doc, report, 'read-' + context.name)) === jsonHash(report));
      const page = (await request('list-' + context.name, listPath(doc), 200, { headers: headers(context.i) }, meta(context.i, doc, 'list'))).data;
      check('list-content-' + context.name, page.total === 1 && page.items.length === 1 && page.items[0].id === report.id
        && page.items.every(row => row.enterpriseId === context.enterprise.id && row.recordId === doc.id));
      await download(context.i, doc, report, 'export-' + context.name, context.name.endsWith('user') ? 403 : 200);
      context.doc = doc; context.report = report;
    }
    const { doc: op, report: v1 } = contexts[1], { doc: own, report: ownReport } = contexts[2];
    const { doc: other, report: otherReport } = contexts[4];
    const anonymousMeta = { auditAction: 'trade-document.report-list', enterpriseId: a.id, recordId: op.id };
    await request('anonymous-list', listPath(op), 401, {}, anonymousMeta);
    await request('anonymous-export', exportPath(op, v1), 401, {}, { ...anonymousMeta, auditAction: 'trade-document.report-export', download: true });
    const repeat = await save(0, op, 1, 'same-source-idempotent');
    check('same-source-same-id-creator-time-snapshot', jsonHash(repeat) === jsonHash(v1), { reportId: repeat.id });
    const changedDraft = draft('doc-a-operator', 2);
    const updated = (await request('document-version-2', path + '/' + op.id, 200, { method: 'PATCH', headers: headers(1),
      body: JSON.stringify({ enterpriseId: a.id, expectedRevision: 1, draft: changedDraft, step: 3 }) },
    { auditAction: 'trade-document.update', memberId: accounts[1].id, enterpriseId: a.id, recordId: op.id })).data;
    check('persisted-source-version-2', updated.revision === 2 && jsonHash(updated.draft) === jsonHash(changedDraft));
    const pair = await Promise.allSettled([save(1, op, 2, 'concurrent-create-a'), save(1, op, 2, 'concurrent-create-b')]);
    check('both-concurrent-posts-succeeded', pair.every(row => row.status === 'fulfilled'));
    const [v2, sameV2] = pair.map(row => row.value);
    check('concurrent-same-source-one-report', jsonHash(v2) === jsonHash(sameV2) && v2.id !== v1.id
      && jsonHash(v2.snapshot.source.draft) === jsonHash(changedDraft), { reportId: v2.id });
    check('old-version-explicitly-selected', jsonHash(await save(1, op, 1, 'explicit-old-source-version')) === jsonHash(v1));
    check('old-snapshot-unchanged', jsonHash(await read(1, op, v1, 'old-report-after-update')) === jsonHash(v1));
    await download(1, op, v1, 'download-old-json'); await download(1, op, v2, 'download-new-json');
    const history = (await request('two-version-history', listPath(op) + '&page=1&pageSize=20', 200, { headers: headers(1) }, meta(1, op, 'list'))).data;
    check('two-version-history-content', history.total === 2 && history.items.length === 2
      && [v1.id, v2.id].every(id => history.items.some(row => row.id === id)), { reportIds: history.items.map(row => row.id) });
    await request('cross-enterprise-record', readPath(other, otherReport, a.id), 403, { headers: headers(0) },
      { ...meta(0, other, 'read'), enterpriseId: a.id });
    await request('cross-enterprise-member', listPath(other), 403, { headers: headers(1) }, meta(1, other, 'list'));
    await request('forged-enterprise', reportPath(op) + query(randomUUID()), 403, { headers: headers(1) }, meta(1, op, 'list'));
    await request('forged-record-id', path + '/' + randomUUID() + '/reports' + query(a.id), 403, { headers: headers(1) },
      { auditAction: 'trade-document.report-list', memberId: accounts[1].id, enterpriseId: a.id });
    await read(2, op, v1, 'cross-user-report', 403);
    await download(2, own, ownReport, 'own-user-no-export', 403);
    await request('different-record-report-id', readPath(own, v1), 404, { headers: headers(1) }, meta(1, own, 'read'));
    await request('different-record-export-id', exportPath(own, v1), 404, { headers: headers(1) }, { ...meta(1, own, 'export'), download: true });
    await save(1, op, 99999, 'nonexistent-source-version', 404);
    for (const [name, extraBody] of [['snapshot', { snapshot: v1.snapshot }], ['project', { projectId: base.projectId }],
      ['actor', { actorMemberId: accounts[0].id }], ['actor-object', { actor: { id: accounts[0].id } }], ['created-by', { createdBy: accounts[0].id }]]) {
      await save(1, op, 1, 'dto-forged-' + name, 400, extraBody);
    }
    for (const [index, revision] of [0, -1, 1.5, '1', 2147483648].entries()) await save(1, op, revision, 'dto-revision-' + index, 400);
    await request('origin-rejected', reportPath(op), 403, { method: 'POST', headers: { ...headers(1), Origin: 'http://untrusted.invalid' },
      body: JSON.stringify({ enterpriseId: a.id, sourceRevision: 1 }) }, meta(1, op, 'create'));

    // Temporary assignment only on a document created above; preserve any unexpected row.
    const assignmentParams = [base.projectId, a.id, op.id, accounts[2].id];
    check('new-assignment-slot-empty', (await sql('SELECT 1 FROM ai_itrade_record_assignment WHERE record_id=$1 AND member_id=$2', [op.id, accounts[2].id])).rowCount === 0);
    let assignmentCreated = false;
    try {
      const inserted = await sql('INSERT INTO ai_itrade_record_assignment(project_id,enterprise_id,record_id,member_id) VALUES($1,$2,$3,$4)', assignmentParams);
      assignmentCreated = inserted.rowCount === 1; check('synthetic-assignment-created', assignmentCreated);
      check('explicit-assignment-read', jsonHash(await read(2, op, v1, 'assigned-user-report-read')) === jsonHash(v1));
      await download(2, op, v1, 'assigned-user-no-export', 403);
    } finally {
      if (assignmentCreated) check('synthetic-assignment-removed', (await sql('DELETE FROM ai_itrade_record_assignment WHERE project_id=$1 AND enterprise_id=$2 AND record_id=$3 AND member_id=$4', assignmentParams)).rowCount === 1);
    }
    await read(2, op, v1, 'assignment-revoked-report-read', 403);

    // Change only an active known synthetic fixture; CAS and finally restore precisely the saved value.
    const membership = { ...fixture.memberships.find(row => row.memberId === accounts[1].id && row.workspaceId === a.workspaceId),
      id: liveMembershipIds.get(accounts[1].id + ':' + a.workspaceId) };
    const memberState = (await sql('SELECT status FROM client_workspace_membership WHERE id=$1 AND member_id=$2 AND workspace_id=$3 AND deleted_at IS NULL AND disabled_at IS NULL AND removed_at IS NULL',
      [membership.id, accounts[1].id, a.workspaceId])).rows;
    check('membership-mutation-precondition', memberState.length === 1 && memberState[0].status === 'active');
    let memberChanged = false;
    try {
      memberChanged = (await sql("UPDATE client_workspace_membership SET status='disabled' WHERE id=$1 AND status=$2 AND member_id=$3 AND workspace_id=$4 AND deleted_at IS NULL AND disabled_at IS NULL AND removed_at IS NULL",
        [membership.id, memberState[0].status, accounts[1].id, a.workspaceId])).rowCount === 1;
      check('membership-temporarily-disabled', memberChanged);
      await read(1, op, v1, 'disabled-membership-read', 403); await download(1, op, v1, 'disabled-membership-export', 403);
    } finally {
      if (memberChanged) check('membership-exactly-restored', (await sql("UPDATE client_workspace_membership SET status=$1 WHERE id=$2 AND member_id=$3 AND workspace_id=$4 AND status='disabled' AND deleted_at IS NULL AND disabled_at IS NULL AND removed_at IS NULL",
        [memberState[0].status, membership.id, accounts[1].id, a.workspaceId])).rowCount === 1);
    }
    const role = fixture.roles.find(row => row.workspaceId === a.workspaceId && row.code === 'ai-itrade-operator');
    for (const [label, permission] of [['view', 'workspace.context.read'], ['operate', 'plugin.ai-itrade.enterprise.operate'], ['export', 'plugin.ai-itrade.enterprise.export']]) {
      const grants = (await sql('SELECT g.id,g.deleted_at FROM client_workspace_role_permission g JOIN client_workspace_permission p ON p.id=g.permission_id WHERE g.role_id=$1 AND p.code=$2', [role.id, permission])).rows;
      check('grant-active-' + label, grants.length === 1 && grants[0].deleted_at === null);
      const grant = grants[0], marker = new Date(); let changed = false;
      try {
        changed = (await sql('UPDATE client_workspace_role_permission SET deleted_at=$1 WHERE id=$2 AND role_id=$3 AND deleted_at IS NULL', [marker, grant.id, role.id])).rowCount === 1;
        check('grant-temporarily-revoked-' + label, changed);
        if (label === 'view') await read(1, op, v1, 'view-revoked-read', 403);
        if (label === 'operate') { await save(1, op, 1, 'operate-revoked-save', 403); await read(1, op, v1, 'view-after-operate-revoke'); }
        if (label === 'export') { await download(1, op, v1, 'export-revoked-download', 403); await read(1, op, v1, 'view-after-export-revoke'); }
      } finally {
        if (changed) check('grant-exactly-restored-' + label, (await sql('UPDATE client_workspace_role_permission SET deleted_at=$1 WHERE id=$2 AND role_id=$3 AND deleted_at=$4', [grant.deleted_at, grant.id, role.id, marker])).rowCount === 1);
      }
    }
    await request('logout', '/client/auth/logout', 200, { method: 'POST', headers: headers(1) }, { auditModule: 'client-auth', auditAction: 'logout' });
    await read(1, op, v1, 'old-session-report-denied', 401);
    await login(1, 'restore');
    check('relogin-restored-report', jsonHash(await read(1, op, v1, 'relogin-saved-report')) === jsonHash(v1));

    await withTestDatabase(async db => {
      let refusedCode = null;
      await fencedQuery(db, 'BEGIN');
      try {
        await fencedQuery(db, 'UPDATE ai_itrade_trade_document_report SET snapshot=snapshot WHERE id=$1 AND record_id=$2', [v1.id, op.id]);
      } catch (error) { refusedCode = error.code; }
      finally { await fencedQuery(db, 'ROLLBACK'); }
      check('immutable-report-update-refused', refusedCode === '23514', { reportId: v1.id, expectedSqlState: '23514', actualSqlState: refusedCode });
    });
    check('immutable-report-still-readable', jsonHash(await read(1, op, v1, 'report-after-rollback')) === jsonHash(v1));
    const persisted = (await sql('SELECT id,source_revision,snapshot,created_by FROM ai_itrade_trade_document_report WHERE record_id=$1 ORDER BY source_revision', [op.id])).rows;
    check('real-pg-source-unique-key', persisted.length === 2 && persisted[0].id === v1.id && persisted[1].id === v2.id
      && persisted[0].source_revision === 1 && persisted[1].source_revision === 2, { reportIds: persisted.map(row => row.id) });
    check('real-pg-snapshots-match-http', jsonHash(persisted[0].snapshot) === jsonHash(v1.snapshot)
      && jsonHash(persisted[1].snapshot) === jsonHash(v2.snapshot) && persisted[0].created_by === v1.createdBy
      && persisted[1].created_by === v2.createdBy, { reportIds: persisted.map(row => row.id), snapshotHashes: persisted.map(row => jsonHash(row.snapshot)) });

    // Negative-only audit outage: exact CIDs + this run's synthetic record/project/enterprise.
    const faultDoc = await createDocument(1, a, 'doc-audit-fault');
    const objectName = 'b7_report_fault_' + run.slice(-12).replaceAll('-', '');
    const faultState = { id: objectName, functionCreated: false, triggerCreated: false };
    temporaryObjects.push(faultState);
    check('fault-objects-absent', (await sql('SELECT 1 FROM pg_proc WHERE proname=$1 UNION ALL SELECT 1 FROM pg_trigger WHERE tgname=$1', [objectName])).rowCount === 0);
    const literal = value => "'" + value.replaceAll("'", "''") + "'";
    try {
      await sql('CREATE FUNCTION public.' + objectName + '() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.module=\'ai-itrade-business\' AND NEW.status=\'success\' '
        + 'AND NEW.request_summary->>\'projectId\'=' + literal(base.projectId) + ' AND NEW.request_summary->>\'enterpriseId\'=' + literal(a.id)
        + ' AND ((NEW.resource_id=' + literal(faultDoc.id) + ' AND NEW.request_summary->>\'correlationId\'=' + literal(run + '-audit-fault-create') + ')'
        + ' OR (NEW.resource_id=' + literal(op.id) + ' AND NEW.request_summary->>\'correlationId\'=' + literal(run + '-audit-fault-export') + '))'
        + ' AND EXISTS (SELECT 1 FROM ai_itrade_scoped_record r WHERE r.id=NEW.resource_id AND r.synthetic=true AND r.project_id='
        + literal(base.projectId) + ') THEN RAISE EXCEPTION \'synthetic B7 audit outage\'; END IF; RETURN NEW; END; $$');
      faultState.functionCreated = true;
      await sql('CREATE TRIGGER ' + objectName + ' BEFORE INSERT ON public.audit_log FOR EACH ROW EXECUTE FUNCTION public.' + objectName + '()');
      faultState.triggerCreated = true;
      await save(1, faultDoc, 1, 'audit-fault-create', 503);
      await download(1, op, v1, 'audit-fault-export', 503);
      check('audit-fault-create-rolled-back', (await sql('SELECT id FROM ai_itrade_trade_document_report WHERE record_id=$1', [faultDoc.id])).rowCount === 0, { recordId: faultDoc.id });
    } finally {
      if (faultState.triggerCreated) { await sql('DROP TRIGGER ' + objectName + ' ON public.audit_log'); faultState.triggerCreated = false; }
      if (faultState.functionCreated) { await sql('DROP FUNCTION public.' + objectName + '()'); faultState.functionCreated = false; }
    }
    // Each request, including guard rejections, must have one original AuditLog row.
    // This deliberately exposes missing guard-level auditing; never waive it as a passing case.
    let auditFailures = 0;
    for (const req of requests) {
      const rows = (await sql('SELECT id,module,action,status,method,user_id,workspace_id,resource_id,request_summary FROM audit_log WHERE request_summary->>\'correlationId\'=$1', [req.correlationId])).rows;
      const row = rows[0], expectedStatus = req.actual < 400 ? 'success' : 'failed';
      const valid = rows.length === 1 && row.module === (req.auditModule ?? 'ai-itrade-business')
        && row.action === req.auditAction && row.status === expectedStatus && row.method === req.method
        && Object.keys(row.request_summary).every(key => ['correlationId', 'enterpriseId', 'projectId'].includes(key))
        && (req.actual >= 400 || !req.recordId || row.resource_id === req.recordId)
        && (req.actual >= 400 || !req.memberId || row.user_id === req.memberId)
        && (req.actual >= 400 || !req.enterpriseId || (row.request_summary.enterpriseId === req.enterpriseId
          && row.request_summary.projectId === base.projectId && row.workspace_id === fixture.enterprises.find(e => e.id === req.enterpriseId)?.workspaceId));
      checks.push({ name: 'unique-original-audit-' + req.name, pass: Boolean(valid), correlationId: req.correlationId,
        expectedRows: 1, actualRows: rows.length, auditIds: rows.map(row => row.id), expectedStatus,
        actualStatus: row?.status ?? null, expectedMethod: req.method, actualMethod: row?.method ?? null });
      if (!valid) auditFailures++;
    }
    check('all-request-cids-have-unique-original-audit', auditFailures === 0, { actualFailures: auditFailures, actualRequests: requests.length });
    status = 'PASS';
  } catch {
    // stage is an authored safe label. Underlying exceptions can contain secrets or business text.
    checks.push({ name: 'execution-completed', pass: false, failedStage: stage });
  }
  const evidence = { status, sourceSha, contractSourceSha, dirty, sourceLayer: dirty ? 'candidate-workspace' : 'committed-workspace',
    run, actualLayer: 'real HTTP + PostgreSQL (only when --execute)', loginCount, checks, requests, documents, reports, temporaryObjects,
    screenshots: [], screenshotsStatus: 'root-browser-acceptance-pending',
    notCovered: ['Full historical account/session matrix: combine with valid B6 evidence', 'Browser, original file bytes and model calls are outside this script'] };
  try {
    mkdirSync(resolve(localRoot, '.artifacts/itrade-test'), { recursive: true, mode: 0o700 });
    writeFileSync(artifact, JSON.stringify(evidence, null, 2) + '\n', { mode: 0o600 });
  } catch { status = 'FAIL'; }
  console.log(JSON.stringify({ status, sourceSha, dirty, run, checks: checks.length, loginCount, artifact: '.artifacts/itrade-test/B7-trade-reports-http.json' }));
  if (status !== 'PASS') process.exitCode = 1;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  if (process.argv.length === 3 && process.argv[2] === '--execute') await execute();
  else { console.error('REJECTED: coordinator must explicitly supply --execute'); process.exitCode = 2; }
}
