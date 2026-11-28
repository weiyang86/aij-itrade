// Coordinator-only. No project dependency/configuration/credential/DB/HTTP is loaded before --execute.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { artifactName, assertDetail, assertPage, assertSafeError, contractSha, cookieShape, demand, exactKeys, inboxPath,
  jobState, key, notice, parseArguments, recognitionIdsFromArtifact, requiredTests, resultStatus, safeRow, same, validDate, uuid } from './contract.mjs';
import { auditFaultPlan } from './audit-fault.mjs';

export async function execute({ stateFixtures = false, auditFault = false } = {}) {
  const localRoot = fileURLToPath(new URL('../../../../', import.meta.url)).replace(/\/$/, '');
  const invocation = 'b8_inapp_' + randomUUID().replaceAll('-', '');
  const checks = [], requests = [], sources = [], temporaryObjects = [], secrets = new Set();
  let stage = 'preflight', notReady = false, loginCount = 0, releaseLock, failure;
  const git = args => execFileSync('git', args, { cwd: localRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  function check(name, pass, ids = {}) {
    stage = name; checks.push(safeRow({ name, status: pass ? 'PASS' : 'FAIL', ...ids }));
    if (!pass) { failure ??= name; throw new Error('ACCEPTANCE_FAILED'); }
  }
  function validate(name, operation, ids = {}) {
    stage = name;
    try { operation(); } catch { check(name, false, ids); }
    check(name, true, ids);
  }
  function notRun(name) { if (!checks.some(row => row.name === name)) checks.push({ name, status: 'NOT_RUN' }); }
  function ready(name, pass) {
    stage = name;
    if (!pass) { notReady = true; checks.push({ name, status: 'NOT_READY' }); throw new Error('SOURCE_NOT_READY'); }
    check(name, true);
  }
  try {
    const { root, directory, profile, paths, assertPrivatePath, loadTestState, validateTestValues } = await import('../../../ai-itrade/test-config.mjs');
    const { withTestDatabase } = await import('../../../ai-itrade/test-database.mjs');
    const { enterpriseAccountsPath } = await import('../../../ai-itrade/enterprise-fixtures/main.mjs');
    const { buildFixture, provenance } = await import('../../../ai-itrade/enterprise-fixtures/fixtures.mjs');
    check('fixed-test-target', root === localRoot && profile.port === 55440 && profile.database === 'ai_itrade_test'
      && profile.user === 'ai_itrade_test' && profile.container === 'ai-itrade-test-postgres' && profile.volume === 'ai-itrade-test-postgres-data');
    const { owner, values } = loadTestState(), namespace = validateTestValues(values).namespace;
    for (const field of ['JWT_SECRET', 'CLIENT_JWT_SECRET', 'CLIENT_AUTH_RATE_LIMIT_SECRET', 'CLIENT_AUTH_TOKEN_SECRET', 'TEST_DATABASE_URL']) secrets.add(values[field]);
    secrets.add(new URL(values.TEST_DATABASE_URL).password);
    check('fixed-http-targets', values.NEXT_PUBLIC_API_URL === 'http://127.0.0.1:4776/api' && values.WEB_URL === 'http://127.0.0.1:4775');
    const sql = (statement, parameters = []) => withTestDatabase(db => db.query(statement, parameters));
    // Each statement gets the original full target/container/volume/identity fence, including DDL and cleanup.
    const transaction = work => withTestDatabase(async db => {
      const query = async (statement, parameters = []) => { await withTestDatabase(async () => {}); return db.query(statement, parameters); };
      await query('BEGIN');
      try {
        await query("SET LOCAL lock_timeout='1500ms'"); await query("SET LOCAL statement_timeout='4000ms'");
        const value = await work(query); await query('COMMIT'); return value;
      } catch {
        // Rollback must run even if a fresh ownership check itself fails; it only discards this transaction.
        await db.query('ROLLBACK'); throw new Error('SHORT_TRANSACTION_FAILED');
      }
    });
    await withTestDatabase(async () => {});
    function privatePath(path, required = false) {
      assertPrivatePath(path); git(['check-ignore', '--quiet', path]);
      if (required) ready('existing-private-file', existsSync(path));
      if (existsSync(path)) {
        const info = lstatSync(path);
        check('private-regular-file', info.isFile() && !info.isSymbolicLink() && (info.mode & 0o077) === 0);
      }
    }
    for (const path of [paths.credentials, enterpriseAccountsPath]) privatePath(path, true);
    const { readSyntheticCredentials } = await import('../../../ai-itrade/test-seed.mjs');
    const base = readSyntheticCredentials(), extra = JSON.parse(readFileSync(enterpriseAccountsPath, 'utf8'));
    check('existing-synthetic-namespace', base.instanceId === owner.instanceId && base.repository === root && base.database === profile.database
      && extra.instanceId === owner.instanceId && extra.repository === root && extra.database === profile.database
      && extra.projectId === base.projectId && same(extra.workspaceIds, base.workspaceIds) && same(extra.provenance, provenance));
    const fixture = buildFixture(base, extra), accounts = [...base.clients, ...extra.clients];
    for (const account of [...accounts, ...base.admins]) { secrets.add(account.password); }
    const lockPath = resolve(directory, 'b8-in-app.lock'), cachePath = resolve(directory, 'b8-in-app-sessions.json');
    privatePath(lockPath); privatePath(cachePath);
    writeFileSync(lockPath, JSON.stringify({ invocation }), { flag: 'wx', mode: 0o600 });
    releaseLock = () => {
      privatePath(lockPath, true); demand(JSON.parse(readFileSync(lockPath, 'utf8')).invocation === invocation); unlinkSync(lockPath);
    };
    function privateWrite(path, data) {
      privatePath(path); const temporary = path + '.' + invocation; privatePath(temporary);
      writeFileSync(temporary, JSON.stringify(data, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
      chmodSync(temporary, 0o600); renameSync(temporary, path);
    }
    const identity = { version: 1, repository: root, instanceId: owner.instanceId, projectId: base.projectId };
    const matchesIdentity = data => Object.entries(identity).every(([field, value]) => data?.[field] === value);
    const cache = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, 'utf8')) : { ...identity, cookies: {} };
    check('private-cache-scope', matchesIdentity(cache) && exactKeys(cache.cookies, Object.keys(cache.cookies)));
    // Reuse G's existing original sessions read-only; never copy its other private reference/model configuration.
    const priorCachePath = resolve(directory, 'b8-trade-recognition-sessions.json');
    privatePath(priorCachePath);
    if (existsSync(priorCachePath)) {
      const prior = JSON.parse(readFileSync(priorCachePath, 'utf8'));
      check('prior-cache-scope', matchesIdentity(prior) && prior.cookies && typeof prior.cookies === 'object');
      for (const account of accounts) if (!cache.cookies[account.id] && cookieShape(prior.cookies[account.id])) cache.cookies[account.id] = prior.cookies[account.id];
    }
    const cookies = cache.cookies;
    for (const cookie of Object.values(cookies)) { check('cache-cookie-shape', cookieShape(cookie)); secrets.add(cookie); secrets.add(cookie.split('=')[1]); }
    const cid = name => invocation + '_' + name;
    async function request(name, target, expected, options = {}) {
      stage = name; await withTestDatabase(async () => {});
      const correlationId = cid(name);
      check('unique-request-cid', key(correlationId) && !requests.some(row => row.correlationId === correlationId)); stage = name;
      const row = { name, status: 'NOT_RUN', correlationId }; requests.push(row);
      const { omitOrigin = false, ...fetchOptions } = options;
      const response = await fetch(values.NEXT_PUBLIC_API_URL + target, { ...fetchOptions, redirect: 'error', signal: AbortSignal.timeout(20000),
        headers: { ...(omitOrigin ? {} : { origin: values.WEB_URL }), 'content-type': 'application/json', 'x-correlation-id': correlationId, ...fetchOptions.headers } });
      row.httpStatus = response.status;
      if (response.status === 429) {
        const retry = Number(response.headers.get('retry-after'));
        if (Number.isSafeInteger(retry) && retry > 0) row.retryAfterSeconds = retry;
        row.status = 'FAIL'; check('rate-limit-stop-no-reset', false, { correlationId, httpStatus: 429 });
      }
      const raw = await response.text();
      check('bounded-json-response', Buffer.byteLength(raw) <= 2 ** 20 && /^application\/json(?:;|$)/i.test(response.headers.get('content-type') ?? ''));
      stage = 'parse-json-' + name; const body = JSON.parse(raw);
      if (response.status >= 400) validate('safe-error-' + name, () => assertSafeError(body, raw, correlationId, [...secrets]), { correlationId });
      check('http-' + name, (Array.isArray(expected) ? expected : [expected]).includes(response.status), { correlationId, httpStatus: response.status });
      check('cid-' + name, response.headers.get('x-correlation-id') === correlationId, { correlationId });
      if (target.startsWith(inboxPath)) {
        check('cache-' + name, (response.status >= 400 ? /(?:^|,\s*)no-store(?:,|$)/i : /private.*no-store/i).test(response.headers.get('cache-control') ?? ''));
        check('no-attachment-' + name, response.headers.get('content-disposition') === null);
        check('no-secret-' + name, [...secrets].every(secret => typeof secret !== 'string' || secret.length < 8 || !raw.includes(secret)));
      }
      row.status = 'PASS'; return { data: body.data, body, response, correlationId };
    }
    function claims(cookie) {
      demand(cookieShape(cookie)); const token = cookie.split('=')[1];
      const value = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
      demand(key(value.sub) && key(value.sessionId) && Number.isSafeInteger(value.tokenVersion) && value.tokenVersion >= 0);
      // Decoding only identifies the DB row; original /auth/me and Guard verify the token, never this script.
      return value;
    }
    async function assertOwnSession(account, cookie) {
      const value = claims(cookie);
      check('session-claims-owner', value.sub === account.id && value.projectId === 'ai-itrade' && value.environment === 'test');
      const rows = (await sql(`SELECT s.id FROM client_auth_session s JOIN member_user m ON m.id=s.member_id
        WHERE s.id=$1 AND s.member_id=$2 AND s.namespace=$3 AND s.status='active' AND s.revoked_at IS NULL AND s.deleted_at IS NULL
        AND s.expires_at>clock_timestamp() AND m.status='active' AND m.deleted_at IS NULL AND m.token_version=$4`,
      [value.sessionId, account.id, namespace, value.tokenVersion])).rows;
      check('session-original-db-owner', rows.length === 1);
    }
    async function login(account, label, force = false) {
      if (!force && cookies[account.id]) {
        const probe = await request('session-probe-' + label, '/client/auth/me', [200, 401], { headers: { cookie: cookies[account.id] } });
        if (probe.response.status === 200) { check('cached-session-owner', probe.data?.id === account.id); await assertOwnSession(account, cookies[account.id]); return; }
        delete cookies[account.id]; privateWrite(cachePath, cache);
      }
      check('bounded-login-count', ++loginCount <= 6, { count: loginCount });
      const result = await request('login-' + label, '/client/auth/login', 200, { method: 'POST', body: JSON.stringify({ email: account.email, password: account.password }) });
      const cookie = result.response.headers.getSetCookie().find(value => value.startsWith('ai_itrade_test_client_session='))?.split(';')[0];
      check('issued-client-cookie', cookieShape(cookie)); secrets.add(cookie); secrets.add(cookie.split('=')[1]);
      cookies[account.id] = cookie; privateWrite(cachePath, cache); await assertOwnSession(account, cookie);
    }
    // Verify immutable synthetic ownership before reading a producer payload or changing any original state.
    for (const enterprise of fixture.enterprises) {
      const rows = (await sql('SELECT project_id,workspace_id,synthetic,status FROM ai_itrade_enterprise WHERE id=$1', [enterprise.id])).rows;
      ready('live-synthetic-enterprise', rows.length === 1 && rows[0].project_id === base.projectId && rows[0].workspace_id === enterprise.workspaceId && rows[0].synthetic === true && rows[0].status === 'active');
    }
    const tables = (await sql("SELECT to_regclass('public.ai_itrade_trade_recognition') AS recognition,to_regclass('public.notification_in_app_message') AS inbox")).rows[0];
    ready('integrated-recognition-and-inbox-schema', Boolean(tables.recognition && tables.inbox));
    let preferred = [];
    const gArtifact = resolve(root, '.artifacts/itrade-test/B8-trade-recognition-http.json');
    if (existsSync(gArtifact)) {
      // Safe report is a hint only; the protected SQL below proves every business/source association.
      check('g-artifact-regular-file', lstatSync(gArtifact).isFile() && !lstatSync(gArtifact).isSymbolicLink());
      preferred = recognitionIdsFromArtifact(JSON.parse(readFileSync(gArtifact, 'utf8')));
    }
    const candidates = (await sql(`SELECT e.id AS event_id,e.correlation_id,e.idempotency_key,e.payload,e.status AS event_status,
      r.id AS recognition_id,r.record_id,r.project_id,r.enterprise_id,r.source_revision,r.reviewed_revision,r.reviewer_member_id,
      r.ai_run_id,r.trace_id,r.prompt_version,(r.review IS NOT NULL) AS reviewed,
      a.status AS run_status,t.status AS trace_status,d.synthetic AS synthetic_record,d.owner_member_id,
      m.id AS existing_message_id,m.read_at AS existing_read_at
      FROM runtime_outbox e JOIN ai_itrade_trade_recognition r ON e.payload->>'messageId'='itrade:recognition-reviewed:'||r.id
      JOIN ai_itrade_scoped_record d ON d.id=r.record_id AND d.project_id=r.project_id AND d.enterprise_id=r.enterprise_id
      JOIN ai_agent_run a ON a.id=r.ai_run_id AND a.project_id=r.project_id
      JOIN ai_execution_trace t ON t.id=r.trace_id AND t.job_id=a.job_id AND t.project_id=r.project_id
      LEFT JOIN notification_in_app_message m ON m.project_id=r.project_id AND m.idempotency_key='notification:'||e.id
      WHERE e.event_type='aij-notification.delivery.requested' AND e.producer='aij-notification' AND e.deleted_at IS NULL
        AND e.payload->>'channelType'='in_app' AND e.payload->>'projectId'=$1 AND r.project_id=$1 AND d.synthetic=true
        AND e.payload->>'recipientId'=ANY($2::text[]) AND r.review IS NOT NULL AND r.reviewed_revision=r.source_revision+1
      ORDER BY (r.id=ANY($3::text[])) DESC,(m.read_at IS NULL) DESC,e.created_at DESC LIMIT 30`,
    [base.projectId, accounts.map(account => account.id), preferred])).rows;
    ready('committed-real-producer-exists', candidates.length > 0);
    const source = candidates.find(row => row.existing_read_at === null && row.event_status === 'processed')
      ?? candidates.find(row => row.existing_read_at === null) ?? candidates[0];
    const actor = accounts.find(account => account.id === source.payload.recipientId);
    const other = accounts.find(account => account.id !== actor.id && fixture.members.some(member => member.id === account.id));
    const enterprise = fixture.enterprises.find(row => row.id === source.enterprise_id);
    check('real-reviewed-business-source', Boolean(enterprise && actor && other) && source.reviewed === true
      && source.synthetic_record === true && source.run_status === 'succeeded' && source.trace_status === 'succeeded'
      && source.reviewer_member_id === actor.id && source.reviewed_revision === source.source_revision + 1
      && key(source.ai_run_id) && key(source.trace_id) && source.prompt_version === 'itrade-trade-recognition/v1' && key(source.correlation_id)
      && source.idempotency_key === 'itrade:recognition-reviewed:' + source.recognition_id
      && source.payload.messageId === source.idempotency_key && source.payload.title === notice.title && source.payload.body === notice.body
      && exactKeys(source.payload, ['projectId', 'messageId', 'recipientId', 'channelType', 'contentType', 'title', 'body'])
      && source.payload.contentType === 'text' && !Object.hasOwn(source.payload, 'recipientAddress')
      && same(source.payload.projectId, base.projectId), { eventId: source.event_id, correlationId: source.correlation_id,
      recognitionId: source.recognition_id, recordId: source.record_id, memberId: actor.id, runId: source.ai_run_id, traceId: source.trace_id });
    for (const account of [actor, other]) {
      const rows = (await sql('SELECT username,email,status,deleted_at,email_verified_at FROM member_user WHERE id=$1', [account.id])).rows;
      ready('live-synthetic-member', rows.length === 1 && rows[0].username === account.username && rows[0].email === account.email
        && rows[0].status === 'active' && rows[0].deleted_at === null && rows[0].email_verified_at !== null);
    }
    let job;
    for (let poll = 0; poll < 45; poll++) {
      const jobs = (await sql(`SELECT id,status,attempts,correlation_id,payload,result_reference,idempotency_key,completed_at FROM runtime_job
        WHERE scope='plugin' AND scope_id=$1 AND plugin_code='aij-notification' AND job_type='aij-notification.deliver'
        AND idempotency_key=$2 AND deleted_at IS NULL`, [base.projectId, 'notification:' + source.event_id])).rows;
      check('unique-original-job', jobs.length <= 1); job = jobs[0];
      if (job) {
        check('valid-original-job-state', jobState(job.status) !== 'INVALID');
        if (jobState(job.status) === 'SUCCEEDED') break;
        check('original-job-not-terminal-failure', jobState(job.status) !== 'FAILED', { jobId: job.id, eventId: source.event_id });
      }
      if (poll < 44) await new Promise(done => setTimeout(done, 1000));
    }
    ready('original-job-completed-before-timeout', job?.status === 'completed');
    const messageId = job.result_reference?.providerMessageId;
    check('provider-receipt-is-message-uuid', uuid(messageId) && exactKeys(job.result_reference, ['providerMessageId']));
    const message = async () => (await sql(`SELECT id,project_id,recipient_id,message_id,idempotency_key,title,body,read_at
      FROM notification_in_app_message WHERE project_id=$1 AND (id=$2::uuid OR idempotency_key=$3 OR message_id=$4)`,
    [base.projectId, messageId, 'notification:' + source.event_id, source.payload.messageId])).rows;
    const persisted = await message(), event = (await sql('SELECT status,scope,payload,correlation_id FROM runtime_outbox WHERE id=$1 AND deleted_at IS NULL', [source.event_id])).rows;
    check('original-outbox-job-provider-receipt', persisted.length === 1 && persisted[0].id === messageId
      && persisted[0].recipient_id === actor.id && persisted[0].project_id === base.projectId
      && persisted[0].message_id === source.payload.messageId && persisted[0].idempotency_key === job.idempotency_key
      && persisted[0].title === notice.title && persisted[0].body === notice.body && job.completed_at !== null
      && job.correlation_id === source.correlation_id && same(job.payload, source.payload)
      && event.length === 1 && event[0].status === 'processed' && same(event[0].payload, source.payload)
      && event[0].correlation_id === source.correlation_id
      && event[0].scope.type === 'plugin' && event[0].scope.id === base.projectId && event[0].scope.pluginCode === 'aij-notification',
    { eventId: source.event_id, jobId: job.id, messageId, memberId: actor.id, correlationId: source.correlation_id, attempts: job.attempts });
    sources.push(safeRow({ name: 'real-business-chain', status: 'PASS', eventId: source.event_id, jobId: job.id, messageId,
      memberId: actor.id, recognitionId: source.recognition_id, recordId: source.record_id, runId: source.ai_run_id, traceId: source.trace_id, correlationId: source.correlation_id }));
    async function auditRows(correlationId) {
      return (await sql('SELECT module,action,status,resource_type,resource_id,user_id,request_summary FROM audit_log WHERE request_summary->>\'correlationId\'=$1', [correlationId])).rows;
    }
    function safeAudit(row, label) {
      validate('safe-audit-' + label, () => {
        demand(row && exactKeys(row.request_summary, Object.keys(row.request_summary))
          && Object.keys(row.request_summary).every(name => ['projectId', 'recipientId', 'correlationId', 'changed'].includes(name)));
        const serialized = JSON.stringify(row);
        demand(!serialized.includes(notice.title) && !serialized.includes(notice.body));
        for (const secret of secrets) if (secret?.length >= 8) demand(!serialized.includes(secret));
      });
    }
    const producerAudits = await auditRows(source.correlation_id);
    const reviews = producerAudits.filter(row => row.module === 'ai-itrade-business' && row.action === 'trade-document.recognition-review' && row.status === 'success');
    const deliveries = producerAudits.filter(row => row.module === 'aij-notification' && row.action === 'in_app_delivered' && row.status === 'success');
    check('original-source-delivery-audits', reviews.length === 1 && reviews[0].resource_id === source.record_id
      && reviews[0].request_summary.projectId === base.projectId && reviews[0].request_summary.enterpriseId === source.enterprise_id
      && deliveries.length === 1 && deliveries[0].resource_id === messageId && deliveries[0].resource_type === 'notification_in_app_message'
      && deliveries[0].user_id === null && deliveries[0].request_summary.projectId === base.projectId && deliveries[0].request_summary.recipientId === actor.id,
    { correlationId: source.correlation_id, eventId: source.event_id, jobId: job.id, messageId });
    safeAudit(deliveries[0], 'original-delivery');
    const reviewAudit = JSON.stringify(reviews[0]);
    check('business-review-audit-no-content-or-token', !reviewAudit.includes(notice.title) && !reviewAudit.includes(notice.body)
      && [...secrets].every(secret => !secret || secret.length < 8 || !reviewAudit.includes(secret)));
    // Reuse G's actual failed-review audit CIDs, including its intentional audit rollback. Do not invoke a producer here.
    const failedReviews = (await sql(`SELECT request_summary->>'correlationId' AS correlation_id FROM audit_log
      WHERE module='ai-itrade-business' AND action='trade-document.recognition-review' AND status='failed'
      AND resource_id=$1 AND request_summary->>'projectId'=$2 ORDER BY created_at DESC LIMIT 30`, [source.record_id, base.projectId])).rows;
    const failedAuditReview = failedReviews.find(row => key(row.correlation_id) && /_audit-review-/.test(row.correlation_id));
    if (failedAuditReview) {
      const failedCid = failedAuditReview.correlation_id;
      const counts = (await sql(`SELECT
        (SELECT COUNT(*)::int FROM runtime_outbox WHERE event_type='aij-notification.delivery.requested' AND correlation_id=$1) AS events,
        (SELECT COUNT(*)::int FROM runtime_job WHERE plugin_code='aij-notification' AND correlation_id=$1) AS jobs,
        (SELECT COUNT(*)::int FROM audit_log WHERE module='aij-notification' AND action='in_app_delivered' AND request_summary->>'correlationId'=$1) AS deliveries`, [failedCid])).rows[0];
      check('failed-review-does-not-deliver', counts.events === 0 && counts.jobs === 0 && counts.deliveries === 0,
        { correlationId: failedCid, recordId: source.record_id, count: counts.events + counts.jobs + counts.deliveries });
    } else notRun('failed-review-does-not-deliver');
    ready('fresh-unread-real-source', persisted[0].read_at === null);
    const detailPath = inboxPath + '/' + messageId, readPath = detailPath + '/read';
    const actorHeaders = () => ({ cookie: cookies[actor.id] }), otherHeaders = () => ({ cookie: cookies[other.id] });
    await login(actor, 'owner'); await login(other, 'other');
    const admin = base.admins[0];
    check('bounded-admin-login', ++loginCount <= 6, { count: loginCount });
    const adminLogin = await request('admin-login', '/auth/login', 200, { method: 'POST', body: JSON.stringify({ username: admin.username, password: admin.password }) });
    const adminToken = adminLogin.data?.accessToken;
    check('real-admin-token-issued', typeof adminToken === 'string' && adminToken.length > 30); secrets.add(adminToken);
    const bearer = { authorization: 'Bearer ' + adminToken };
    async function page(name, filter = 'all', headers = actorHeaders(), memberId = actor.id) {
      const result = await request(name, inboxPath + '?page=1&pageSize=100&filter=' + filter, 200, { headers });
      validate('list-dto-' + name, () => assertPage(result.data, 1, 100, filter));
      const expected = (await sql(`SELECT id,COUNT(*) OVER()::int AS total FROM notification_in_app_message WHERE project_id=$1 AND recipient_id=$2
        AND ($3='all' OR ($3='unread' AND read_at IS NULL) OR ($3='read' AND read_at IS NOT NULL)) ORDER BY created_at DESC,id DESC LIMIT 100`, [base.projectId, memberId, filter])).rows;
      check('list-exact-original-recipient-' + name, result.data.total === (expected[0]?.total ?? 0)
        && same(result.data.items.map(row => row.id), expected.map(row => row.id)), { memberId, count: expected.length });
      return result.data;
    }
    async function detail(name) {
      const result = await request(name, detailPath, 200, { headers: actorHeaders() });
      validate('detail-dto-' + name, () => assertDetail(result.data, messageId)); return result.data;
    }
    // Exact existing target UUID throughout; an invented UUID cannot prove cross-user/project isolation.
    await request('anonymous-detail', detailPath, 401); check('anonymous-rejected', true);
    await request('admin-bearer-detail', detailPath, 401, { headers: bearer });
    await request('admin-kind-cookie', detailPath, 401, { headers: { cookie: 'ai_itrade_test_client_session=' + adminToken } }); check('admin-token-rejected', true);
    await request('cross-user-detail', detailPath, [403, 404], { headers: otherHeaders() });
    await request('cross-user-read', readPath, [403, 404], { method: 'PATCH', headers: otherHeaders(), body: '{}' });
    check('cross-user-existing-uuid-rejected', !(await page('other-inbox', 'all', otherHeaders(), other.id)).items.some(row => row.id === messageId), { messageId, memberId: other.id });
    const invalidQueries = ['?unknown=1', '?memberId=forged', '?projectId=forged', '?page=1&page=2', '?pageSize=1&pageSize=2',
      '?filter=all&filter=unread', '?page=0', '?page=100001', '?pageSize=101', '?filter=unknown', '?page[]=1'];
    for (const [index, query] of invalidQueries.entries()) await request('bad-list-' + index, inboxPath + query, 400, { headers: actorHeaders() });
    await request('bad-detail-query', detailPath + '?page=1', 400, { headers: actorHeaders() });
    await request('duplicate-detail-query', detailPath + '?page=1&page=2', 400, { headers: actorHeaders() });
    for (const [index, body] of ['{"read":true}', '{"read":true,"read":false}', '[]', 'null'].entries())
      await request('bad-read-body-' + index, readPath, 400, { method: 'PATCH', headers: actorHeaders(), body });
    await request('bad-read-query', readPath + '?filter=all', 400, { method: 'PATCH', headers: actorHeaders(), body: '{}' }); check('strict-dto-rejected', true);
    await request('invalid-detail-uuid', inboxPath + '/invalid-uuid', 400, { headers: actorHeaders() });
    await request('invalid-read-uuid', inboxPath + '/invalid-uuid/read', 400, { method: 'PATCH', headers: actorHeaders(), body: '{}' }); check('invalid-uuid-rejected', true);
    for (const [label, headers, omitOrigin] of [['foreign', { origin: 'https://foreign.invalid' }, false], ['missing', {}, true], ['cross-site', { 'sec-fetch-site': 'cross-site' }, false]])
      await request('origin-' + label, readPath, 403, { method: 'PATCH', headers: { ...actorHeaders(), ...headers }, omitOrigin, body: '{}' });
    check('origin-rejected', true); check('negative-reads-did-not-mutate', (await message())[0].read_at === null);

    // State and audit fixture implementations are below; all are root-reviewed explicit opt-ins.
    if (stateFixtures) {
      const installationRows = (await sql('SELECT id,status,disabled_at,updated_at FROM plugin_installation WHERE project_id=$1 AND plugin_code=$2', [base.projectId, 'aij-notification'])).rows;
      ready('original-plugin-initially-enabled', installationRows.length === 1 && installationRows[0].status === 'enabled');
      const prior = installationRows[0], marker = new Date(); let changed = false;
      const temporary = { name: 'original-plugin-state', status: 'CLEANUP_REQUIRED' }; temporaryObjects.push(temporary);
      try {
        changed = await transaction(async query => {
          await query('SELECT pg_advisory_xact_lock(hashtext($1))', ['plugin-lifecycle:' + base.projectId + ':aij-notification']);
          const result = await query("UPDATE plugin_installation SET status='installed',disabled_at=$1,updated_at=$1 WHERE id=$2 AND project_id=$3 AND plugin_code='aij-notification' AND status='enabled' AND updated_at=$4", [marker, prior.id, base.projectId, prior.updated_at]);
          return result.rowCount === 1;
        });
        check('plugin-fixture-exact-target', changed);
        await request('plugin-disabled-detail', detailPath, [403, 404], { headers: actorHeaders() });
        await request('plugin-disabled-read', readPath, [403, 404], { method: 'PATCH', headers: actorHeaders(), body: '{}' });
        check('disabled-original-plugin-rejected', (await message())[0].read_at === null);
      } finally {
        // Inspect our exact marker even after an ambiguous COMMIT response. Never enable a pre-disabled or concurrently changed row.
        const current = (await sql('SELECT status,disabled_at,updated_at FROM plugin_installation WHERE id=$1 AND project_id=$2', [prior.id, base.projectId])).rows[0];
        if (current?.status === 'installed' && Number(current.disabled_at) === Number(marker) && Number(current.updated_at) === Number(marker)) {
          await transaction(async query => {
            await query('SELECT pg_advisory_xact_lock(hashtext($1))', ['plugin-lifecycle:' + base.projectId + ':aij-notification']);
            check('plugin-exact-restore-write', (await query("UPDATE plugin_installation SET status=$1,disabled_at=$2,updated_at=$3 WHERE id=$4 AND project_id=$5 AND status='installed' AND disabled_at=$6 AND updated_at=$6", [prior.status, prior.disabled_at, prior.updated_at, prior.id, base.projectId, marker])).rowCount === 1);
          });
        }
        const restored = (await sql('SELECT id,status,disabled_at,updated_at FROM plugin_installation WHERE id=$1 AND project_id=$2', [prior.id, base.projectId])).rows;
        check('plugin-exact-initial-state-restored', same(restored, [prior])); temporary.status = 'REMOVED';
      }
      const accountState = async () => (await sql('SELECT status,token_version,email_verified_at,deleted_at FROM member_user WHERE id=$1', [actor.id])).rows[0];
      const priorAccount = await accountState(), oldCookie = cookies[actor.id], oldClaims = claims(oldCookie);
      ready('account-fixture-initially-active', priorAccount?.status === 'active' && priorAccount.deleted_at === null && priorAccount.email_verified_at !== null);
      const accountTemporary = { name: 'original-account-state', status: 'CLEANUP_REQUIRED' }; temporaryObjects.push(accountTemporary);
      const changeStatus = (name, status) => request(name, '/admin/clients/status', 200, { method: 'PATCH', headers: bearer,
        body: JSON.stringify({ memberId: actor.id, target: status, currentPassword: admin.password }) });
      try {
        const disabled = await changeStatus('disable-account', 'disabled');
        check('original-disable-revoked-sessions', disabled.data?.changed === true && disabled.data.revokedSessions >= 1);
        await request('disabled-account-detail', detailPath, 401, { headers: { cookie: oldCookie } }); check('disabled-account-rejected', true);
      } finally {
        const current = await accountState();
        if (current?.status === 'disabled' && current.token_version === priorAccount.token_version + 1) await changeStatus('restore-account', priorAccount.status);
        const restored = await accountState();
        check('account-restored-without-session-resurrection', restored?.status === priorAccount.status
          && restored.token_version >= priorAccount.token_version && restored.token_version <= priorAccount.token_version + 1
          && same(restored.email_verified_at, priorAccount.email_verified_at));
        accountTemporary.status = 'REMOVED';
      }
      await request('restored-old-session', detailPath, 401, { headers: { cookie: oldCookie } }); check('restored-account-old-session-rejected', true);
      const oldSession = (await sql('SELECT status,revoked_at FROM client_auth_session WHERE id=$1 AND member_id=$2 AND namespace=$3', [oldClaims.sessionId, actor.id, namespace])).rows;
      check('disabled-session-stays-revoked', oldSession.length === 1 && oldSession[0].status === 'revoked' && oldSession[0].revoked_at !== null);
      await login(actor, 'after-enable', true);
    } else for (const name of ['disabled-original-plugin-rejected', 'disabled-account-rejected', 'restored-account-old-session-rejected']) notRun(name);

    if (auditFault) {
      const objectName = 'b8_inapp_fault_' + randomUUID().replaceAll('-', '').slice(0, 24);
      const plan = auditFaultPlan({ objectName, projectId: base.projectId, memberId: actor.id, messageId,
        eventId: source.event_id, recordId: source.record_id, correlationId: cid('audit-fault-read') });
      const objectCount = async () => (await sql('SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname=$1 AND p.proname=$2 UNION ALL SELECT 1 FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname=$1 AND c.relname=$3 AND t.tgname=$2', ['public', objectName, 'audit_log'])).rowCount;
      check('fault-objects-initially-absent', await objectCount() === 0);
      const temporary = { name: 'read-audit-fault', status: 'CLEANUP_REQUIRED' }; temporaryObjects.push(temporary);
      try {
        await transaction(async query => { await query(plan.createFunction); await query(plan.createTrigger); });
        await request('audit-fault-read', readPath, 503, { method: 'PATCH', headers: actorHeaders(), body: '{}' });
        const failedRows = await auditRows(cid('audit-fault-read'));
        check('audit-failure-has-no-success-audit', !failedRows.some(row => row.module === 'aij-notification' && row.action === 'in_app_read' && row.status === 'success'));
        check('read-audit-failure-rolls-back', (await message()).length === 1 && (await message())[0].read_at === null, { messageId, correlationId: cid('audit-fault-read') });
      } finally {
        await transaction(async query => { await query(plan.dropTrigger); await query(plan.dropFunction); });
        check('audit-fault-objects-removed', await objectCount() === 0); temporary.status = 'REMOVED';
      }
    } else notRun('read-audit-failure-rolls-back');

    const own = await page('own-list'), before = await detail('own-detail');
    check('own-list-detail', own.items.some(row => row.id === messageId) && before.readAt === null, { messageId, memberId: actor.id });
    check('unread-filter', (await page('own-unread', 'unread')).items.some(row => row.id === messageId), { messageId });
    const first = await request('mark-read', readPath, 200, { method: 'PATCH', headers: actorHeaders(), body: '{}' });
    const second = await request('repeat-mark-read', readPath, 200, { method: 'PATCH', headers: actorHeaders(), body: '{}' });
    check('read-idempotence', exactKeys(first.data, ['id', 'readAt']) && first.data.id === messageId && validDate(first.data.readAt)
      && exactKeys(second.data, ['id', 'readAt']) && same(first.data, second.data) && (await message())[0].read_at.toISOString() === first.data.readAt, { messageId });
    const refreshed = await detail('read-refresh'), readList = await page('own-read', 'read'), unreadList = await page('after-read-unread', 'unread');
    check('read-filter-refresh', refreshed.readAt === first.data.readAt && readList.items.some(row => row.id === messageId && row.readAt === first.data.readAt)
      && !unreadList.items.some(row => row.id === messageId), { messageId });
    const oldCookie = cookies[actor.id], originalClaims = claims(oldCookie);
    await request('logout-owner', '/client/auth/logout', 200, { method: 'POST', headers: { cookie: oldCookie } });
    delete cookies[actor.id]; privateWrite(cachePath, cache);
    await request('revoked-owner-detail', detailPath, 401, { headers: { cookie: oldCookie } });
    const revoked = (await sql('SELECT status,revoked_at FROM client_auth_session WHERE id=$1 AND member_id=$2 AND namespace=$3', [originalClaims.sessionId, actor.id, namespace])).rows;
    check('revoked-original-session-rejected', revoked.length === 1 && revoked[0].status === 'revoked' && revoked[0].revoked_at !== null);
    await login(actor, 'relogin', true);
    check('real-relogin-restores-read', cookies[actor.id] !== oldCookie && (await detail('relogin-detail')).readAt === first.data.readAt
      && (await page('relogin-read-list', 'read')).items.some(row => row.id === messageId && row.readAt === first.data.readAt), { messageId, memberId: actor.id });
    // Verify original transactional success audits only; Guard/DTO rejections may occur before the inbox transaction.
    const actions = [['own-list', 'in_app_listed'], ['own-detail', 'in_app_opened'], ['mark-read', 'in_app_read'], ['repeat-mark-read', 'in_app_read'], ['relogin-detail', 'in_app_opened']];
    for (const [name, action] of actions) {
      const rows = (await auditRows(cid(name))).filter(row => row.module === 'aij-notification' && row.action === action);
      check('original-audit-' + name, rows.length === 1 && rows[0].status === 'success' && rows[0].resource_type === 'notification_in_app_message'
        && rows[0].user_id === null && rows[0].request_summary.projectId === base.projectId && rows[0].request_summary.recipientId === actor.id
        && (action === 'in_app_listed' || rows[0].resource_id === messageId)
        && (name !== 'mark-read' || rows[0].request_summary.changed === true) && (name !== 'repeat-mark-read' || rows[0].request_summary.changed === false),
      { messageId, correlationId: cid(name) }); safeAudit(rows[0], name);
    }
    check('receipt-and-unique-message-preserved', (await message()).length === 1 && (await message())[0].id === messageId);
    // No foreign issuer/session or real foreign resource is provisioned by this tool. These stay explicit gaps.
    notRun('real-wrong-project-token-rejected'); notRun('cross-project-existing-resource-rejected');
  } catch {
    failure ??= key(stage) ? stage : 'execution';
    if (!notReady) checks.push({ name: failure, status: 'FAIL' });
  } finally {
    if (releaseLock) try { releaseLock(); } catch { checks.push({ name: 'local-lock-cleanup', status: 'FAIL' }); }
  }
  for (const name of requiredTests) notRun(name);
  for (const row of requests) if (row.status === 'NOT_RUN') row.status = 'FAIL';
  const status = resultStatus([...checks, ...temporaryObjects], notReady);
  const evidence = { status, contractSha, checks: checks.map(safeRow), requests: requests.map(safeRow), sources: sources.map(safeRow), temporaryObjects: temporaryObjects.map(safeRow),
    counts: { checks: checks.length, requests: requests.length, logins: loginCount } };
  let written = false;
  try {
    const artifact = resolve(localRoot, '.artifacts/itrade-test', artifactName);
    for (let cursor = artifact; cursor !== localRoot; cursor = dirname(cursor)) demand(!lstatSync(cursor, { throwIfNoEntry: false })?.isSymbolicLink());
    git(['check-ignore', '--quiet', artifact]); mkdirSync(dirname(artifact), { recursive: true, mode: 0o700 });
    const temporary = artifact + '.' + invocation;
    writeFileSync(temporary, JSON.stringify(evidence, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    chmodSync(temporary, 0o600); renameSync(temporary, artifact); written = true;
  } catch { /* Only safe authored status reaches stdout; never print caught IO/SQL/HTTP exceptions. */ }
  console.log(JSON.stringify({ status: written ? status : 'FAIL', ...(failure ? { test: failure } : {}), counts: evidence.counts }));
  if (!written || status !== 'PASS') process.exitCode = 1;
  return evidence;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  let options;
  try { options = parseArguments(process.argv.slice(2)); }
  catch { console.error(JSON.stringify({ status: 'REJECTED', test: 'explicit-execute-required' })); process.exitCode = 2; }
  if (options) await execute(options);
}
