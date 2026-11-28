// Coordinator-only. No project module, private configuration, HTTP or DB is loaded before --execute.
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { agentCode, promptVersion, contractSha, types, hash, same, scopedKey, source, validateSuggestion,
  manualReview, validateReference, parseArguments } from './contract.mjs';

async function execute({ liveModels }) {
  const localRoot = fileURLToPath(new URL('../../../../', import.meta.url));
  const artifact = resolve(localRoot, '.artifacts/itrade-test/B8-trade-recognition-http.json');
  const invocation = 'b8_' + randomUUID().replaceAll('-', '');
  const checks = [], requests = [], records = [], temporaryObjects = [];
  let stage = 'preflight', failureTest, status = 'FAIL', loginCount = 0, ref, saveRef, releaseLock;
  let reportChain = 'NOT_RUN', modelEvidence = 'NOT_RUN', safeHttpStatus, retryAfterSeconds;
  const git = args => execFileSync('git', args, { cwd: localRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const check = (name, pass, ids = {}) => {
    stage = name; checks.push({ name, status: pass ? 'PASS' : 'FAIL', ...ids });
    if (!pass) { failureTest ??= name; throw new Error('ACCEPTANCE_FAILED'); }
  };
  // Authored labels only. Never serialize caught errors, input/output, SQL parameters or headers.
  try {
    const { root, directory, profile, paths, assertPrivatePath, loadTestState } = await import('../../../ai-itrade/test-config.mjs');
    const { withTestDatabase } = await import('../../../ai-itrade/test-database.mjs');
    const { enterpriseAccountsPath } = await import('../../../ai-itrade/enterprise-fixtures/main.mjs');
    const { buildFixture, provenance } = await import('../../../ai-itrade/enterprise-fixtures/fixtures.mjs');
    check('fixed-test-target', root === localRoot.replace(/\/$/, '') && profile.port === 55440
      && profile.database === 'ai_itrade_test' && profile.user === 'ai_itrade_test'
      && profile.container === 'ai-itrade-test-postgres' && profile.volume === 'ai-itrade-test-postgres-data');
    const { owner, values } = loadTestState();
    const sql = async (statement, parameters = []) => {
      try { return await withTestDatabase(db => db.query(statement, parameters)); }
      catch { failureTest ??= stage; throw new Error('DATABASE_OPERATION_FAILED'); }
    };
    await withTestDatabase(async () => {});
    check('fixed-http-targets', values.NEXT_PUBLIC_API_URL === 'http://127.0.0.1:4776/api' && values.WEB_URL === 'http://127.0.0.1:4775');
    function privatePath(path, required = false) {
      assertPrivatePath(path); git(['check-ignore', '--quiet', path]);
      if (required) check('private-file-exists', existsSync(path));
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
    const fixture = buildFixture(base, extra), accounts = [...base.clients.slice(0, 3), ...extra.clients];
    const [a, b] = fixture.enterprises;
    const referencePath = resolve(directory, 'b8-trade-recognition-reference.json');
    const sessionsPath = resolve(directory, 'b8-trade-recognition-sessions.json');
    const lockPath = resolve(directory, 'b8-trade-recognition.lock');
    for (const path of [referencePath, sessionsPath, lockPath]) privatePath(path);
    // Exclusive local lock: a stale lock needs coordinator inspection, never automatic removal.
    writeFileSync(lockPath, JSON.stringify({ invocation }), { flag: 'wx', mode: 0o600 });
    releaseLock = () => {
      if (JSON.parse(readFileSync(lockPath, 'utf8')).invocation !== invocation) throw new Error('LOCK_OWNER_CHANGED');
      unlinkSync(lockPath);
    };
    function privateWrite(path, data) {
      privatePath(path);
      const temporary = path + '.' + invocation;
      privatePath(temporary); writeFileSync(temporary, JSON.stringify(data, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
      renameSync(temporary, path); chmodSync(path, 0o600);
    }
    const identity = { instanceId: owner.instanceId, projectId: base.projectId, repository: root };
    ref = existsSync(referencePath) ? JSON.parse(readFileSync(referencePath, 'utf8')) : {
      version: 1, ...identity, slots: types.map(type => ({ type, sourceRevision: 1,
        key: 'b8_' + hash(owner.instanceId + ':trade-recognition:v1:' + type), evidence: {} })),
    };
    validateReference(ref, identity); saveRef = () => { validateReference(ref, identity); privateWrite(referencePath, ref); }; saveRef();
    const cache = existsSync(sessionsPath) ? JSON.parse(readFileSync(sessionsPath, 'utf8')) : { version: 1, ...identity, cookies: {} };
    check('session-cache-scope', cache.version === 1 && cache.instanceId === owner.instanceId && cache.projectId === base.projectId && cache.repository === root);
    const cookies = cache.cookies;
    const headers = member => ({ cookie: cookies[accounts[member].id] });
    const prefix = '/client/plugins/ai-itrade/trade-documents';
    const query = enterpriseId => '?enterpriseId=' + encodeURIComponent(enterpriseId);
    const recognitions = slot => prefix + '/' + slot.recordId + '/recognitions';
    const detailPath = slot => recognitions(slot) + '/' + slot.recognitionId;
    const contexts = [{ member: 1, enterprise: a }, { member: 2, enterprise: a }, { member: 0, enterprise: b }];
    function cid(name) { return invocation + '_' + name; }
    async function request(name, target, expected, options = {}, audit = null) {
      try { return await httpRequest(name, target, expected, options, audit); }
      catch { failureTest ??= name; throw new Error('REQUEST_FAILED'); }
    }
    async function httpRequest(name, target, expected, options, audit) {
      stage = name;
      // GETs can write audits; every request receives the full DB/container/volume/identity fence.
      await withTestDatabase(async () => {});
      const correlationId = cid(name);
      check('unique-cid', correlationId.length <= 128 && !requests.some(row => row.correlationId === correlationId));
      const row = { name, correlationId, status: 'NOT_RUN', method: options.method ?? 'GET', audit };
      requests.push(row);
      stage = name;
      const response = await fetch(values.NEXT_PUBLIC_API_URL + target, { ...options, redirect: 'error', signal: AbortSignal.timeout(30000),
        headers: { origin: values.WEB_URL, 'content-type': 'application/json', 'x-correlation-id': correlationId, ...options.headers } });
      row.httpStatus = response.status; safeHttpStatus = response.status;
      if (response.status === 429) {
        const seconds = Number(response.headers.get('retry-after'));
        retryAfterSeconds = Number.isSafeInteger(seconds) && seconds > 0 ? seconds : null;
        check('rate-limit-stop-no-bucket-reset', false, { correlationId });
      }
      const allowed = Array.isArray(expected) ? expected : [expected];
      check('http-' + name, allowed.includes(response.status), { correlationId });
      check('cid-' + name, response.headers.get('x-correlation-id') === correlationId, { correlationId });
      check('json-content-' + name, /^application\/json(?:;|$)/i.test(response.headers.get('content-type') ?? ''));
      if (target.startsWith(prefix)) check('private-cache-' + name, /private.*no-store/.test(response.headers.get('cache-control') ?? ''));
      const bytes = Buffer.from(await response.arrayBuffer());
      check('bounded-response-' + name, bytes.length <= 2 ** 20);
      const body = JSON.parse(bytes.toString('utf8'));
      if (response.status >= 400) {
        check('no-data-' + name, body.data === null && response.headers.get('content-disposition') === null
          && body.error?.correlationId === correlationId);
      }
      row.status = 'PASS';
      return { data: body.data, response, body, bytes, correlationId };
    }
    const business = (slot, event) => ({ action: 'trade-document.' + event, recordId: slot.recordId, enterpriseId: slot.enterpriseId });
    async function login(member) {
      const account = accounts[member];
      if (cookies[account.id]) {
        check('cached-cookie-shape', /^ai_itrade_test_client_session=[A-Za-z0-9_.-]+$/.test(cookies[account.id]));
        const probe = await request('session-probe-' + member, '/client/auth/me', [200, 401], { headers: headers(member) });
        if (probe.response.status === 200) { check('cached-session-member', probe.data?.id === account.id); return; }
        delete cookies[account.id]; privateWrite(sessionsPath, cache);
      }
      check('login-budget', ++loginCount <= 4, { count: loginCount });
      const result = await request('login-' + member, '/client/auth/login', 200, { method: 'POST',
        body: JSON.stringify({ email: account.email, password: account.password }) });
      const cookie = result.response.headers.getSetCookie().find(value => value.startsWith('ai_itrade_test_client_session='))?.split(';')[0];
      check('session-issued', typeof cookie === 'string' && /^ai_itrade_test_client_session=[A-Za-z0-9_.-]+$/.test(cookie));
      cookies[account.id] = cookie; privateWrite(sessionsPath, cache);
    }
    for (const enterprise of [a, b]) {
      const rows = (await sql('SELECT project_id,workspace_id,synthetic,status FROM ai_itrade_enterprise WHERE id=$1', [enterprise.id])).rows;
      check('live-synthetic-enterprise', rows.length === 1 && rows[0].project_id === base.projectId && rows[0].workspace_id === enterprise.workspaceId
        && rows[0].synthetic === true && rows[0].status === 'active');
    }
    const memberships = new Map();
    for (const member of [0, 1, 2, 5]) {
      const account = accounts[member];
      const rows = (await sql('SELECT username,email,status,deleted_at,email_verified_at FROM member_user WHERE id=$1', [account.id])).rows;
      check('live-synthetic-account', rows.length === 1 && rows[0].username === account.username && rows[0].email === account.email
        && rows[0].status === 'active' && rows[0].deleted_at === null && rows[0].email_verified_at !== null);
      for (const membership of fixture.memberships.filter(row => row.memberId === account.id)) {
        const rows = (await sql('SELECT id,role_id,status,deleted_at,disabled_at,removed_at FROM client_workspace_membership WHERE member_id=$1 AND workspace_id=$2',
          [account.id, membership.workspaceId])).rows;
        check('live-member-not-membership-id', rows.length === 1 && rows[0].role_id === membership.roleId && rows[0].status === 'active'
          && ['deleted_at', 'disabled_at', 'removed_at'].every(key => rows[0][key] === null));
        memberships.set(account.id + ':' + membership.workspaceId, { ...rows[0], memberId: account.id, workspaceId: membership.workspaceId });
      }
      await login(member);
    }
    const runCount = async () => Number((await sql('SELECT count(*)::int AS count FROM ai_agent_run WHERE project_id=$1 AND agent_code=$2', [base.projectId, agentCode])).rows[0].count);
    const beforeRunCount = await runCount();
    async function snapshot() {
      const counts = (await sql(`SELECT (SELECT count(*)::int FROM ai_agent_run WHERE project_id=$1 AND agent_code=$2) AS runs,
        (SELECT count(*)::int FROM ai_itrade_trade_recognition WHERE project_id=$1) AS recognitions,
        (SELECT count(*)::int FROM ai_itrade_trade_document_version v JOIN ai_itrade_scoped_record r ON r.id=v.record_id WHERE r.project_id=$1) AS versions,
        (SELECT count(*)::int FROM ai_itrade_trade_document_report p JOIN ai_itrade_scoped_record r ON r.id=p.record_id WHERE r.project_id=$1) AS reports`, [base.projectId, agentCode])).rows[0];
      // Compare business content in memory; never emit source/suggestion/review JSON or its hash.
      const bindings = (await sql('SELECT id,ai_run_id,trace_id,suggestion,parse_error_code,review,reviewed_revision FROM ai_itrade_trade_recognition WHERE project_id=$1 ORDER BY id', [base.projectId])).rows;
      return { ...counts, bindings };
    }
    async function denied(name, slot, expected, member, method = 'GET', body, suffix = '', overrideHeaders = {}) {
      const before = await snapshot();
      const target = suffix === 'submit' ? recognitions(slot) : detailPath(slot) + suffix;
      const event = suffix === 'submit' ? 'recognition-request' : suffix === '/refresh' ? 'recognition-refresh' : suffix === '/review' ? 'recognition-review' : 'recognition-read';
      await request(name, target + (method === 'GET' ? query(slot.enterpriseId) : ''), expected, {
        method, headers: { ...(member === null ? {} : headers(member)), ...overrideHeaders }, ...(body ? { body: JSON.stringify(body) } : {}),
      }, business(slot, event));
      check('denial-no-business-write-' + name, same(before, await snapshot()));
    }
    // Recover original documents by exact synthetic source version after an ambiguous response/crash.
    for (const [index, slot] of ref.slots.entries()) {
      const context = contexts[index], draft = source(slot.type, owner.instanceId);
      slot.enterpriseId ??= context.enterprise.id; slot.memberId ??= accounts[context.member].id;
      check('reference-owner-scope', slot.enterpriseId === context.enterprise.id && slot.memberId === accounts[context.member].id);
      const rows = (await sql(`SELECT r.id FROM ai_itrade_scoped_record r JOIN ai_itrade_trade_document_version v ON v.record_id=r.id
        WHERE r.project_id=$1 AND r.enterprise_id=$2 AND r.owner_member_id=$3 AND r.synthetic=true AND r.kind='trade-document'
        AND v.revision=1 AND v.draft=$4::jsonb`, [base.projectId, slot.enterpriseId, slot.memberId, JSON.stringify(draft)])).rows;
      check('unique-synthetic-source-' + slot.type, rows.length <= 1);
      if (!slot.recordId && rows.length === 1) { slot.recordId = rows[0].id; saveRef(); }
      if (!slot.recordId) {
        check('live-flag-required-for-new-document-' + slot.type, liveModels);
        const result = await request('create-' + slot.type, prefix, 201, { method: 'POST', headers: headers(context.member),
          body: JSON.stringify({ enterpriseId: slot.enterpriseId, sourceMode: 'text', draft, step: 2 }) },
        { action: 'trade-document.create', enterpriseId: slot.enterpriseId });
        slot.recordId = result.data.id; saveRef();
      }
      check('source-reference-matches-' + slot.type, rows.length === 0 || rows[0].id === slot.recordId);
      const document = (await request('document-' + slot.type, prefix + '/' + slot.recordId + query(slot.enterpriseId), 200,
        { headers: headers(context.member) }, business(slot, 'read'))).data;
      check('source-document-owner-' + slot.type, document.id === slot.recordId && document.enterpriseId === slot.enterpriseId
        && document.ownerMemberId === slot.memberId && document.synthetic === true && document.sourceMode === 'text' && document.file === null);
      slot.currentRevision = document.revision;
      const key = scopedKey(base.projectId, slot.enterpriseId, context.enterprise.workspaceId, slot.recordId, slot.memberId, slot.key);
      const bindings = (await sql(`SELECT g.id,g.ai_run_id,g.source_revision,g.reviewed_revision,g.suggestion,g.parse_error_code,ar.status
        FROM ai_itrade_trade_recognition g LEFT JOIN ai_agent_run ar ON ar.id=g.ai_run_id AND ar.project_id=g.project_id
        WHERE g.project_id=$1 AND g.record_id=$2 AND g.idempotency_key=$3`,
        [base.projectId, slot.recordId, key])).rows;
      check('single-original-key-binding-' + slot.type, bindings.length <= 1);
      if (bindings[0]) {
        check('original-source-revision-' + slot.type, bindings[0].source_revision === 1);
        check('reference-recognition-immutable-' + slot.type, !slot.recognitionId || slot.recognitionId === bindings[0].id);
        slot.recognitionId = bindings[0].id;
        slot.boundRun = Boolean(bindings[0].ai_run_id);
        if (bindings[0].ai_run_id) {
          check('reference-run-immutable-' + slot.type, !slot.runId || slot.runId === bindings[0].ai_run_id);
          slot.runId = bindings[0].ai_run_id;
        }
        saveRef();
      }
      const originalRuns = (await sql('SELECT id FROM ai_agent_run WHERE project_id=$1 AND workspace_id=$2 AND member_id=$3 AND agent_code=$4 AND idempotency_key=$5',
        [base.projectId, context.enterprise.workspaceId, slot.memberId, agentCode, key])).rows;
      check('single-original-admission-' + slot.type, originalRuns.length <= 1 && (originalRuns.length === 0 || bindings.length === 1));
      if (originalRuns[0]) {
        check('original-admission-reference-' + slot.type, !slot.runId || slot.runId === originalRuns[0].id);
        slot.runId = originalRuns[0].id; saveRef();
      }
      if (!liveModels) check('default-requires-succeeded-reviewed-evidence-' + slot.type, bindings.length === 1
        && bindings[0].status === 'succeeded' && bindings[0].suggestion !== null && bindings[0].parse_error_code === null
        && bindings[0].reviewed_revision === 2 && document.revision === 2);
      records.push({ recordId: slot.recordId, ...(slot.recognitionId ? { recognitionId: slot.recognitionId } : {}) });
    }
    const primary = ref.slots[0];
    // Rejections run before the first paid submission. Valid keys always identify an existing source.
    const submitBody = slot => ({ enterpriseId: slot.enterpriseId, expectedRevision: slot.currentRevision, idempotencyKey: slot.key });
    const anonymous = { ...primary, recognitionId: primary.recognitionId ?? 'missing-recognition' };
    await denied('anonymous', anonymous, 401, null);
    await denied('cross-enterprise', anonymous, [403, 404], 5);
    await denied('unassigned-user', anonymous, [403, 404], 2);
    await denied('forged-enterprise', { ...anonymous, enterpriseId: 'forged-enterprise' }, [403, 404], 1);
    await denied('forged-record', { ...anonymous, recordId: 'forged-record' }, [403, 404], 1);
    await denied('invalid-source-revision', primary, 409, 1, 'POST', { ...submitBody(primary), expectedRevision: 2147483646 }, 'submit');
    for (const key of ['source', 'sourceRevision', 'runId', 'promptVersion', 'unknown']) {
      await denied('forged-' + key, primary, 400, 1, 'POST', { ...submitBody(primary), [key]: 'forged' }, 'submit');
    }
    await denied('invalid-revision-type', primary, 400, 1, 'POST', { ...submitBody(primary), expectedRevision: '1' }, 'submit');
    await denied('foreign-origin', primary, 403, 1, 'POST', submitBody(primary), 'submit', { origin: 'https://invalid.example.test' });
    await denied('cross-site', primary, 403, 1, 'POST', submitBody(primary), 'submit', { 'sec-fetch-site': 'cross-site' });

    async function auditFault(name, slot, operation, action) {
      const objectName = 'b8_fault_' + randomUUID().replaceAll('-', '');
      const state = { name: objectName, functionCreated: false, triggerCreated: false }; temporaryObjects.push(state);
      const literal = value => "'" + value.replaceAll("'", "''") + "'";
      check('audit-fault-name-unused', (await sql('SELECT 1 FROM pg_proc WHERE proname=$1 UNION ALL SELECT 1 FROM pg_trigger WHERE tgname=$1', [objectName])).rowCount === 0);
      try {
        state.functionCreated = true;
        await sql('CREATE FUNCTION public.' + objectName + '() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.module=\'ai-itrade-business\' AND NEW.status=\'success\' '
          + 'AND NEW.request_summary->>\'projectId\'=' + literal(base.projectId) + ' AND NEW.request_summary->>\'enterpriseId\'=' + literal(slot.enterpriseId)
          + ' AND NEW.resource_id=' + literal(slot.recordId) + ' AND NEW.request_summary->>\'correlationId\'=' + literal(cid(name))
          + (action ? ' AND NEW.action=' + literal(action) : '')
          + ' AND EXISTS(SELECT 1 FROM ai_itrade_scoped_record r WHERE r.id=NEW.resource_id AND r.synthetic=true AND r.project_id='
          + literal(base.projectId) + ') THEN RAISE EXCEPTION \'synthetic B8 audit outage\'; END IF; RETURN NEW; END; $$');
        state.triggerCreated = true;
        await sql('CREATE TRIGGER ' + objectName + ' BEFORE INSERT ON public.audit_log FOR EACH ROW EXECUTE FUNCTION public.' + objectName + '()');
        await operation();
      } finally {
        // Inspect even after an ambiguous CREATE response; the unique name was proven absent above.
        const installed = (await sql('SELECT EXISTS(SELECT 1 FROM pg_proc WHERE proname=$1) AS "functionExists", EXISTS(SELECT 1 FROM pg_trigger WHERE tgname=$1) AS "triggerExists"', [objectName])).rows[0];
        if (installed.triggerExists) await sql('DROP TRIGGER ' + objectName + ' ON public.audit_log');
        state.triggerCreated = false;
        if (installed.functionExists) await sql('DROP FUNCTION public.' + objectName + '()');
        state.functionCreated = false;
      }
    }
    async function read(slot, member, name) {
      return (await request(name, detailPath(slot) + query(slot.enterpriseId), 200, { headers: headers(member) }, business(slot, 'recognition-read'))).data;
    }
    for (const [index, slot] of ref.slots.entries()) {
      const { member } = contexts[index], draft = source(slot.type, owner.instanceId);
      let detail;
      if (!slot.boundRun) {
        check('live-flag-required-for-unbound-admission-' + slot.type, liveModels);
        check('admission-source-still-original-' + slot.type, slot.currentRevision === 1);
        // Persist intent BEFORE transport. Uncertain responses are retried only under --live-models with this same key.
        slot.admissionAttempted = true; saveRef();
        if (!slot.evidence.auditSettleCid) {
          const name = 'audit-settle-' + slot.type, before = await snapshot();
          await auditFault(name, slot, () => request(name, recognitions(slot), 503, { method: 'POST', headers: headers(member),
            body: JSON.stringify(submitBody(slot)) }, business(slot, 'recognition-request')), 'trade-document.recognition-settle');
          const rows = (await sql('SELECT id,ai_run_id,suggestion,parse_error_code,review FROM ai_itrade_trade_recognition WHERE project_id=$1 AND record_id=$2', [base.projectId, slot.recordId])).rows;
          const after = await snapshot();
          check('audit-settle-no-suggestion-or-human-version-' + slot.type, rows.length === 1 && rows[0].ai_run_id === null
            && rows[0].suggestion === null && rows[0].parse_error_code === null && rows[0].review === null
            && after.versions === before.versions && after.reports === before.reports && after.runs - before.runs <= 1);
          const key = scopedKey(base.projectId, slot.enterpriseId, contexts[index].enterprise.workspaceId, slot.recordId, slot.memberId, slot.key);
          const admitted = (await sql('SELECT id FROM ai_agent_run WHERE project_id=$1 AND workspace_id=$2 AND member_id=$3 AND agent_code=$4 AND idempotency_key=$5',
            [base.projectId, contexts[index].enterprise.workspaceId, slot.memberId, agentCode, key])).rows;
          check('audit-failure-keeps-original-run-truth-' + slot.type, admitted.length === 1 && (!slot.runId || slot.runId === admitted[0].id));
          slot.recognitionId = rows[0].id; slot.runId = admitted[0].id; slot.evidence.auditSettleCid = cid(name); saveRef();
        }
        const response = await request('admit-' + slot.type, recognitions(slot), 201, { method: 'POST', headers: headers(member),
          body: JSON.stringify(submitBody(slot)) }, business(slot, 'recognition-request'));
        detail = response.data;
        check('same-key-recovers-original-admission-' + slot.type, !slot.runId || slot.runId === detail.recognition.runId);
        slot.recognitionId = detail.recognition.id; slot.runId = detail.recognition.runId; slot.boundRun = true; saveRef();
      } else detail = await read(slot, member, 'existing-' + slot.type);
      check('bound-original-run-' + slot.type, Boolean(slot.runId) && detail.recognition.runId === slot.runId);
      // Bound refresh reads the ORIGINAL run. An unbound refresh is forbidden in default mode.
      for (let poll = 0; (['queued', 'running'].includes(detail.recognition.status) || (detail.recognition.status === 'succeeded' && !detail.suggestion)) && poll < 90; poll++) {
        if (poll) await new Promise(done => setTimeout(done, 1000));
        detail = (await request('refresh-' + slot.type + '-' + poll, detailPath(slot) + '/refresh', 201, {
          method: 'POST', headers: headers(member), body: JSON.stringify({ enterpriseId: slot.enterpriseId }),
        }, business(slot, 'recognition-refresh'))).data;
        check('refresh-same-original-run-' + slot.type, detail.recognition.runId === slot.runId);
      }
      check('real-succeeded-parsed-' + slot.type, detail.recognition.status === 'succeeded' && detail.suggestion !== null && detail.recognition.parseErrorCode === null);
      validateSuggestion(detail.suggestion, draft); check('exact-quotes-utf16-' + slot.type, true);
      check('source-agent-prompt-trace-' + slot.type, detail.recognition.sourceRevision === 1 && detail.recognition.promptVersion === promptVersion && Boolean(detail.traceId));
      slot.traceId = detail.traceId; saveRef();
      const original = (await sql(`SELECT r.id,r.status,r.agent_code,r.workspace_id,r.member_id,r.input,r.snapshot,
        t.id AS trace_id,t.status AS trace_status,t.prompt_tokens,t.completion_tokens,t.attempt
        FROM ai_agent_run r JOIN ai_execution_trace t ON t.job_id=r.job_id AND t.project_id=r.project_id
        WHERE r.id=$1 AND r.project_id=$2 AND t.id=$3`, [slot.runId, base.projectId, slot.traceId])).rows;
      check('original-owner-run-trace-' + slot.type, original.length === 1 && original[0].status === 'succeeded' && original[0].trace_status === 'succeeded'
        && original[0].agent_code === agentCode && original[0].workspace_id === contexts[index].enterprise.workspaceId && original[0].member_id === slot.memberId
        && original[0].prompt_tokens > 0 && original[0].completion_tokens > 0);
      // Verify source text from original execution input without persisting it into the evidence.
      check('original-run-input-source-' + slot.type, original[0].input?.documentType === slot.type && original[0].input?.text === draft.text
        && original[0].snapshot?.agent?.code === agentCode && typeof original[0].snapshot?.agent?.instructions === 'string'
        && original[0].snapshot.agent.instructions.includes(promptVersion));
      modelEvidence = 'PARTIAL';
      if (slot.currentRevision === 1) {
        check('parsed-source-current-' + slot.type, detail.recognition.sourceIsCurrent === true);
        const replay = (await request('same-key-' + slot.type, recognitions(slot), 201, { method: 'POST', headers: headers(member),
          body: JSON.stringify(submitBody(slot)) }, business(slot, 'recognition-request'))).data;
        check('same-key-same-run-' + slot.type, replay.recognition.id === slot.recognitionId && replay.recognition.runId === slot.runId && same(replay.suggestion, detail.suggestion));
        slot.evidence.idempotencyCid = cid('same-key-' + slot.type); saveRef();
        const review = manualReview(detail.suggestion);
        if (!slot.evidence.auditReviewCid) {
          const name = 'audit-review-' + slot.type;
          await auditFault(name, slot, () => denied(name, slot, 503, member, 'POST', { enterpriseId: slot.enterpriseId, expectedRevision: 1, review }, '/review'));
          slot.evidence.auditReviewCid = cid(name); saveRef();
        }
        check('live-flag-required-for-first-review-' + slot.type, liveModels);
        detail = (await request('review-' + slot.type, detailPath(slot) + '/review', 201, { method: 'POST', headers: headers(member),
          body: JSON.stringify({ enterpriseId: slot.enterpriseId, expectedRevision: 1, review }) }, business(slot, 'recognition-review'))).data;
        check('original-document-version-appended-' + slot.type, detail.document?.revision === 2 && detail.recognition.reviewedRevision === 2);
        slot.currentRevision = 2; saveRef();
      }
      check('reviewed-history-' + slot.type, detail.recognition.reviewedRevision === 2 && detail.recognition.sourceIsCurrent === false
        && same(detail.review, manualReview(detail.suggestion)) && detail.reviewerMemberId === slot.memberId
        && detail.review.summary !== detail.suggestion.summary);
      await denied('same-key-new-source-' + slot.type, slot, 409, member, 'POST', submitBody(slot), 'submit');
      await denied('repeat-review-' + slot.type, slot, 409, member, 'POST', { enterpriseId: slot.enterpriseId,
        expectedRevision: 2, review: manualReview(detail.suggestion) }, '/review');
      const versions = (await request('versions-' + slot.type, prefix + '/' + slot.recordId + '/versions' + query(slot.enterpriseId), 200,
        { headers: headers(member) }, business(slot, 'versions'))).data;
      const expectedDraft = { ...draft, fields: detail.review.fields.map(field => ({ ...field, provenance: 'manual' })) };
      check('original-source-and-human-versions-' + slot.type, versions.length === 2 && versions[0].revision === 2 && versions[1].revision === 1
        && same(versions[1].draft, draft) && same(versions[0].draft, expectedDraft) && versions[0].actorMemberId === slot.memberId);
      const reread = await read(slot, member, 'readback-' + slot.type);
      check('persisted-model-and-manual-separate-' + slot.type, same(reread.suggestion, detail.suggestion) && same(reread.review, detail.review));
      const refreshed = (await request('refresh-reviewed-' + slot.type, detailPath(slot) + '/refresh', 201, { method: 'POST', headers: headers(member),
        body: JSON.stringify({ enterpriseId: slot.enterpriseId }) }, business(slot, 'recognition-refresh'))).data;
      check('refresh-preserves-model-review-original-run-' + slot.type, refreshed.recognition.runId === slot.runId
        && refreshed.recognition.reviewedRevision === 2 && refreshed.recognition.sourceIsCurrent === false
        && same(refreshed.suggestion, detail.suggestion) && same(refreshed.review, detail.review));
      await denied('review-authority-' + slot.type, slot, 400, member, 'POST', { enterpriseId: slot.enterpriseId,
        expectedRevision: 2, review: { ...manualReview(detail.suggestion), runId: 'forged-run' } }, '/review');
      const page = (await request('list-' + slot.type, recognitions(slot) + query(slot.enterpriseId), 200,
        { headers: headers(member) }, business(slot, 'recognition-list'))).data;
      check('recognition-history-single-' + slot.type, page.total === 1 && page.items.length === 1 && page.items[0].id === slot.recognitionId);
      const afterDocument = (await request('document-after-' + slot.type, prefix + '/' + slot.recordId + query(slot.enterpriseId), 200,
        { headers: headers(member) }, business(slot, 'read'))).data;
      check('original-document-readback-' + slot.type, afterDocument.revision === 2 && same(afterDocument.draft, expectedDraft));

      const reports = prefix + '/' + slot.recordId + '/reports';
      const savedReports = (await sql('SELECT id FROM ai_itrade_trade_document_report WHERE record_id=$1 AND source_revision=2 AND format_version=2 AND format=$2',
        [slot.recordId, 'json'])).rows;
      check('single-persisted-report-' + slot.type, savedReports.length <= 1);
      check('default-reuses-existing-report-' + slot.type, liveModels || savedReports.length === 1);
      if (!slot.evidence.auditReportCid) {
        const name = 'audit-report-' + slot.type, before = await snapshot();
        await auditFault(name, slot, () => request(name, reports, 503, { method: 'POST', headers: headers(member),
          body: JSON.stringify({ enterpriseId: slot.enterpriseId, sourceRevision: 2 }) }, business(slot, 'report-create')));
        check('audit-failure-no-report-created-' + slot.type, same(before, await snapshot()));
        slot.evidence.auditReportCid = cid(name); saveRef();
      }
      const report = (await request('report-create-' + slot.type, reports, 201, { method: 'POST', headers: headers(member),
        body: JSON.stringify({ enterpriseId: slot.enterpriseId, sourceRevision: 2 }) }, business(slot, 'report-create'))).data;
      const recognition = report.snapshot?.recognition;
      check('ai-source-report-v2-' + slot.type, report.formatVersion === 2 && report.sourceRevision === 2
        && report.snapshot?.title === '人工复核报告 / 含AI识别来源，未进行风险分析'
        && report.snapshot.source?.recordId === slot.recordId && report.snapshot.source?.sourceRevision === 2
        && same(report.snapshot.source?.draft, expectedDraft) && recognition?.id === slot.recognitionId
        && recognition.runId === slot.runId && recognition.traceId === slot.traceId && recognition.promptVersion === promptVersion
        && recognition.sourceRevision === 1 && recognition.reviewedRevision === 2 && recognition.appliesToSelectedRevision === true
        && same(recognition.suggestion, detail.suggestion) && same(recognition.review, detail.review));
      if (slot.reportId) check('same-report-id-on-rerun-' + slot.type, slot.reportId === report.id);
      slot.reportId = report.id; saveRef();
      const repeated = (await request('report-idempotent-' + slot.type, reports, 201, { method: 'POST', headers: headers(member),
        body: JSON.stringify({ enterpriseId: slot.enterpriseId, sourceRevision: 2 }) }, business(slot, 'report-create'))).data;
      check('report-idempotent-snapshot-' + slot.type, same(repeated, report));
      const reportDetail = (await request('report-detail-' + slot.type, reports + '/' + report.id + query(slot.enterpriseId), 200,
        { headers: headers(member) }, business(slot, 'report-read'))).data;
      const reportList = (await request('report-list-' + slot.type, reports + query(slot.enterpriseId), 200,
        { headers: headers(member) }, business(slot, 'report-list'))).data;
      check('report-list-detail-' + slot.type, same(reportDetail, report) && reportList.items.some(item => item.id === report.id));
      reportChain = 'PARTIAL';
      const download = await request('report-export-' + slot.type, reports + '/' + report.id + '/export' + query(slot.enterpriseId), member === 2 ? 403 : 200,
        { headers: headers(member) }, business(slot, 'report-export'));
      if (member !== 2) check('original-export-json-bytes-' + slot.type, download.bytes.equals(Buffer.from(JSON.stringify(report, null, 2) + '\n'))
        && download.response.headers.get('content-disposition') === 'attachment; filename="trade-review-' + report.id + '.json"');
      // Audit outage must withhold already-persisted suggestion and report bytes as well.
      await auditFault('audit-read-' + slot.type, slot, () => denied('audit-read-' + slot.type, slot, 503, member));
      if (member !== 2) await auditFault('audit-export-' + slot.type, slot, async () => {
        await request('audit-export-' + slot.type, reports + '/' + report.id + '/export' + query(slot.enterpriseId), 503,
          { headers: headers(member) }, business(slot, 'report-export'));
      });
    }
    modelEvidence = 'PASS'; reportChain = 'PASS';
    check('at-most-three-original-runs', new Set(ref.slots.map(slot => slot.runId)).size === 3 && (await runCount()) - beforeRunCount <= 3, { count: 3 });

    // Assignment uses the actual member ID and an existing original scoped record, never a fabricated FK.
    const assignment = (await sql('SELECT member_id FROM ai_itrade_record_assignment WHERE project_id=$1 AND enterprise_id=$2 AND record_id=$3 AND member_id=$4',
      [base.projectId, a.id, primary.recordId, accounts[2].id])).rows;
    check('assignment-initially-absent', assignment.length === 0);
    let assignmentAttempted = false;
    const assignmentState = { name: 'assignment', restorePending: false }; temporaryObjects.push(assignmentState);
    try {
      assignmentAttempted = true; assignmentState.restorePending = true;
      const assigned = (await sql('INSERT INTO ai_itrade_record_assignment(project_id,enterprise_id,record_id,member_id) VALUES($1,$2,$3,$4)',
        [base.projectId, a.id, primary.recordId, accounts[2].id])).rowCount === 1;
      check('assignment-created-on-original-record', assigned);
      const visible = await read(primary, 2, 'explicit-assignment');
      check('assigned-user-reads-original-suggestion', visible.recognition.id === primary.recognitionId && visible.recognition.requestedByCurrentMember === false);
    } finally {
      if (assignmentAttempted) {
        await sql('DELETE FROM ai_itrade_record_assignment WHERE project_id=$1 AND enterprise_id=$2 AND record_id=$3 AND member_id=$4',
          [base.projectId, a.id, primary.recordId, accounts[2].id]);
        check('assignment-exactly-removed', (await sql('SELECT 1 FROM ai_itrade_record_assignment WHERE project_id=$1 AND enterprise_id=$2 AND record_id=$3 AND member_id=$4',
          [base.projectId, a.id, primary.recordId, accounts[2].id])).rowCount === 0);
        assignmentState.restorePending = false;
      }
    }
    await denied('assignment-withdrawn', primary, [403, 404], 2);
    await denied('forged-recognition', { ...primary, recognitionId: 'forged-recognition' }, 404, 1);
    const otherRecognition = ref.slots[1].recognitionId;
    await denied('recognition-from-other-source', { ...primary, recognitionId: otherRecognition }, 404, 1);
    await denied('other-requester-refresh', primary, 403, 0, 'POST', { enterpriseId: primary.enterpriseId }, '/refresh');

    async function temporaryChange(name, select, parameters, mutate, restore, operation) {
      const rows = (await sql(select, parameters)).rows;
      check(name + '-one-original-row', rows.length === 1); const original = rows[0]; let attempted = false;
      const state = { name, restorePending: false }; temporaryObjects.push(state);
      try { attempted = true; state.restorePending = true; check(name + '-changed', (await mutate(original)).rowCount === 1); await operation(); }
      finally {
        if (attempted) {
          await restore(original);
          check(name + '-exactly-restored', same((await sql(select, parameters)).rows, [original]));
          state.restorePending = false;
        }
      }
    }
    const membership = memberships.get(accounts[1].id + ':' + a.workspaceId);
    const marker = new Date();
    await temporaryChange('membership', 'SELECT id,status,disabled_at FROM client_workspace_membership WHERE id=$1 AND member_id=$2 AND workspace_id=$3',
      [membership.id, accounts[1].id, a.workspaceId], row => {
        check('membership-original-active', row.status === 'active' && row.disabled_at === null);
        return sql("UPDATE client_workspace_membership SET status='disabled',disabled_at=$1 WHERE id=$2 AND status='active' AND disabled_at IS NULL", [marker, row.id]);
      }, row => sql("UPDATE client_workspace_membership SET status=$1,disabled_at=$2 WHERE id=$3 AND status='disabled' AND disabled_at=$4", [row.status, row.disabled_at, row.id, marker]),
      () => denied('inactive-membership', primary, 403, 1));
    const role = fixture.roles.find(row => row.workspaceId === a.workspaceId && row.code === 'ai-itrade-operator');
    await temporaryChange('execute-grant', 'SELECT g.id,g.deleted_at FROM client_workspace_role_permission g JOIN client_workspace_permission p ON p.id=g.permission_id WHERE g.role_id=$1 AND p.code=$2',
      [role.id, 'workspace.ai.execute'], row => {
        check('execute-grant-original-active', row.deleted_at === null);
        return sql('UPDATE client_workspace_role_permission SET deleted_at=$1 WHERE id=$2 AND deleted_at IS NULL', [marker, row.id]);
      }, row => sql('UPDATE client_workspace_role_permission SET deleted_at=$1 WHERE id=$2 AND deleted_at=$3', [row.deleted_at, row.id, marker]),
      () => denied('execute-grant-revoked', primary, 403, 1, 'POST', { enterpriseId: primary.enterpriseId }, '/refresh'));
    await temporaryChange('disabled-account', 'SELECT id,status,updated_at FROM member_user WHERE id=$1 AND deleted_at IS NULL', [accounts[2].id], row => {
      check('disabled-account-original-active', row.status === 'active');
      return sql("UPDATE member_user SET status='disabled',updated_at=$1 WHERE id=$2 AND status='active' AND deleted_at IS NULL AND updated_at=$3", [marker, row.id, row.updated_at]);
    }, row => sql("UPDATE member_user SET status=$1,updated_at=$2 WHERE id=$3 AND status='disabled' AND deleted_at IS NULL AND updated_at=$4", [row.status, row.updated_at, row.id, marker]),
    () => denied('disabled-member-account', ref.slots[1], [401, 403], 2));
    // Logout permanently revokes the old session. Never restore tokenVersion or session rows.
    await request('logout', '/client/auth/logout', 200, { method: 'POST', headers: headers(5) });
    const oldCookie = cookies[accounts[5].id]; delete cookies[accounts[5].id]; privateWrite(sessionsPath, cache);
    await denied('old-session', ref.slots[2], 401, null, 'GET', undefined, '', { cookie: oldCookie });

    // CID identifies one request; submit/refresh legitimately have admission and settle actions.
    // Require one row PER original action and no duplicated action, and a failed audit for every denial.
    const evidenceCids = ref.slots.flatMap(slot => Object.values(slot.evidence));
    const auditCids = [...new Set([...requests.filter(row => row.audit).map(row => row.correlationId), ...evidenceCids])];
    const audits = (await sql('SELECT id,action,status,method,resource_id,request_summary FROM audit_log WHERE module=$1 AND request_summary->>\'correlationId\'=ANY($2::text[])',
      ['ai-itrade-business', auditCids])).rows;
    const auditsFor = correlationId => audits.filter(row => row.request_summary.correlationId === correlationId);
    for (const req of requests.filter(row => row.audit)) {
      const rows = auditsFor(req.correlationId);
      const actions = rows.map(row => row.action);
      check('unique-original-actions-' + req.name, actions.length > 0 && new Set(actions).size === actions.length
        && rows.every(row => Object.keys(row.request_summary).every(key => ['projectId', 'enterpriseId', 'correlationId'].includes(key))), { correlationId: req.correlationId, count: rows.length });
      check('original-audit-action-' + req.name, actions.includes(req.audit.action)
        && rows.every(row => row.method === req.method)
        && (req.httpStatus < 400 ? rows.every(row => row.status === 'success') : rows.some(row => row.status === 'failed')),
      { correlationId: req.correlationId });
      if (req.httpStatus < 400 && req.audit.recordId) check('audit-original-record-' + req.name,
        rows.every(row => row.resource_id === req.audit.recordId), { recordId: req.audit.recordId });
      if (req.httpStatus < 400 && ['trade-document.recognition-request', 'trade-document.recognition-refresh'].includes(req.audit.action)) {
        check('original-settle-audit-' + req.name, actions.includes('trade-document.recognition-settle'), { correlationId: req.correlationId });
      }
    }
    for (const slot of ref.slots) {
      for (const [kind, correlationId] of Object.entries(slot.evidence)) {
        const rows = auditsFor(correlationId);
        const action = { idempotencyCid: 'recognition-request', auditReviewCid: 'recognition-review',
          auditSettleCid: 'recognition-settle', auditReportCid: 'report-create' }[kind];
        check('persisted-' + kind + '-' + slot.type, rows.some(row => row.action === 'trade-document.' + action
          && row.status === (kind === 'idempotencyCid' ? 'success' : 'failed') && row.resource_id === slot.recordId));
      }
      check('required-persisted-idempotency-audit-evidence-' + slot.type, Boolean(slot.evidence.idempotencyCid
        && slot.evidence.auditReviewCid && slot.evidence.auditSettleCid && slot.evidence.auditReportCid));
    }
    check('all-temporary-objects-removed', temporaryObjects.every(row => !row.functionCreated && !row.triggerCreated && !row.restorePending));
    check('default-no-new-model-runs', liveModels || (await runCount()) === beforeRunCount);
    status = 'PASS';
  } catch {
    checks.push({ name: 'execution-completed', status: 'FAIL', failedTest: failureTest ?? stage });
  } finally {
    if (releaseLock) { try { releaseLock(); } catch { checks.push({ name: 'local-lock-cleanup', status: 'FAIL' }); status = 'FAIL'; } }
  }
  const safeId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value) ? value : null;
  const evidence = { status, invocation, contractSha, liveModels, modelEvidence, reportChain, loginCount,
    checks, requests: requests.map(row => ({ name: row.name, correlationId: row.correlationId, status: row.status, method: row.method,
      ...(row.httpStatus === undefined ? {} : { httpStatus: row.httpStatus }) })),
    records: Array.isArray(ref?.slots) ? ref.slots.filter(slot => slot && typeof slot === 'object').map(slot => ({
      recordId: safeId(slot.recordId), recognitionId: safeId(slot.recognitionId), runId: safeId(slot.runId),
      traceId: safeId(slot.traceId), reportId: safeId(slot.reportId) })) : records,
    temporaryObjects: temporaryObjects.map(row => ({ test: row.name ?? 'audit-fault', status: row.functionCreated || row.triggerCreated || row.restorePending ? 'CLEANUP_REQUIRED' : 'REMOVED' })),
    ...(safeHttpStatus === undefined ? {} : { lastHttpStatus: safeHttpStatus }),
    ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }) };
  try {
    const directory = dirname(artifact);
    for (let cursor = artifact; cursor !== localRoot.replace(/\/$/, ''); cursor = dirname(cursor)) {
      if (lstatSync(cursor, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error('UNSAFE_PATH');
    }
    git(['check-ignore', '--quiet', artifact]); mkdirSync(directory, { recursive: true, mode: 0o700 });
    const temporary = artifact + '.' + invocation;
    writeFileSync(temporary, JSON.stringify(evidence, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
    chmodSync(temporary, 0o600); renameSync(temporary, artifact);
  } catch { status = 'FAIL'; }
  console.log(JSON.stringify({ status, test: failureTest ?? stage, invocation, checks: checks.length, loginCount, modelEvidence, reportChain }));
  if (status !== 'PASS') process.exitCode = 1;
  return evidence;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  let options;
  try { options = parseArguments(process.argv.slice(2)); }
  catch { console.error(JSON.stringify({ status: 'REJECTED', test: 'explicit-execute-required' })); process.exitCode = 2; }
  if (options) await execute(options);
}
