import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { chmodSync, existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webUrl, campaignsPath as cp, tasksPath as tp, generationsPath as gp, artifactName,
  assertTargets, assertRequestTarget, assertDetail, auditMatches, selectSavedVersion, makeEvidence, templates, query, idPattern, cookiePattern } from './contract.mjs';

// Imported only by main --execute. No private configuration is read at module scope.
export async function execute(options) {
  assert.equal(options.execute, true);
  const evidence = makeEvidence(), requests = [], sessions = new Map(), cleanups = [];
  const run = 'b8-campaign-' + randomUUID(), localRoot = realpathSync(fileURLToPath(new URL('../../../../', import.meta.url)));
  let stage = 'target', sql, withDB, lockClient, initialCounts, sourceSnapshots = [], loginCount = 0;
  const pass = (name, meta) => evidence.set(name, 'PASS', meta);
  const verify = (name, condition, meta) => {
    stage = name; evidence.set(name, condition ? 'PASS' : 'FAIL', meta); assert.ok(condition, 'B8 acceptance failed');
  };
  const group = (name, fn) => async () => { stage = name; await fn(); pass(name); };
  const registerCleanup = fn => { const entry = { pending: true, fn }; cleanups.push(entry); return entry; };
  const cleanup = async entry => { if (entry.pending) { await entry.fn(); entry.pending = false; } };
  try {
    const config = await import('../../../ai-itrade/test-config.mjs');
    const database = await import('../../../ai-itrade/test-database.mjs');
    const { enterpriseAccountsPath } = await import('../../../ai-itrade/enterprise-fixtures/main.mjs');
    const { buildFixture, provenance, additionalAccountIdentities } = await import('../../../ai-itrade/enterprise-fixtures/fixtures.mjs');
    assert.equal(config.root, localRoot);
    const { values, owner } = config.loadTestState();
    assertTargets(values, config.profile);
    withDB = database.withTestDatabase;
    // The original helper validates local Docker context, ownership labels, port, image, container,
    // volume and live DB identity on EVERY call, including each HTTP request and SQL statement.
    sql = (text, params = []) => withDB(db => db.query(text, params));
    const fenced = async (db, text, params = []) => { await withDB(async () => {}); return db.query(text, params); };
    // Keep one checked connection for the run lock; individual operations still re-enter the fence.
    const lockReady = new Promise((resolveReady, rejectReady) => {
      let unlock;
      const released = new Promise(done => { unlock = done; });
      lockClient = { release: unlock };
      lockClient.done = withDB(async db => {
        const r = await fenced(db, "SELECT pg_try_advisory_lock(hashtext('ai-itrade-b8-campaign-http')) AS locked");
        assert.equal(r.rows[0].locked, true);
        resolveReady();
        try { await released; }
        finally { await fenced(db, "SELECT pg_advisory_unlock(hashtext('ai-itrade-b8-campaign-http'))"); }
      }).catch(() => { lockClient.failed = true; rejectReady(new Error('Target or lock failed')); });
    });
    await lockReady;
    pass('target');
    const counts = async () => (await sql(`SELECT
      (SELECT count(*)::int FROM ai_agent_run) AS runs,
      (SELECT count(*)::int FROM ai_evaluation_budget_reservation) AS reservations`)).rows[0];
    initialCounts = await counts();

    function privateFile(path, required = true) {
      config.assertPrivatePath(path);
      execFileSync('git', ['check-ignore', '--quiet', path], { cwd: localRoot, stdio: 'ignore' });
      if (!required && !existsSync(path)) return false;
      const stat = lstatSync(path);
      assert.ok(stat.isFile() && !stat.isSymbolicLink() && (stat.mode & 0o077) === 0);
      assert.ok(stat.size < 1024 * 1024); return true;
    }
    privateFile(config.paths.credentials); privateFile(enterpriseAccountsPath);
    const { readSyntheticCredentials } = await import('../../../ai-itrade/test-seed.mjs');
    const base = readSyntheticCredentials(), extra = JSON.parse(readFileSync(enterpriseAccountsPath, 'utf8'));
    assert.equal(base.instanceId, owner.instanceId); assert.equal(extra.instanceId, owner.instanceId);
    assert.equal(extra.repository, localRoot); assert.equal(extra.database, config.profile.database);
    assert.equal(extra.projectId, base.projectId); assert.deepEqual(extra.workspaceIds, base.workspaceIds);
    assert.deepEqual(extra.provenance, provenance);
    const identities = additionalAccountIdentities(owner.instanceId);
    for (const [i, identity] of identities.entries()) for (const key of ['kind', 'id', 'username', 'email', 'nickname']) assert.equal(extra.clients[i][key], identity[key]);
    const fixture = buildFixture(base, extra), accounts = [...base.clients.slice(0, 3), ...extra.clients];
    const [a, b] = fixture.enterprises, memberships = new Map(), grants = new Map();
    for (const e of fixture.enterprises) {
      const rows = (await sql('SELECT project_id,workspace_id,synthetic,status FROM ai_itrade_enterprise WHERE id=$1', [e.id])).rows;
      assert.equal(rows.length, 1); assert.equal(rows[0].project_id, base.projectId); assert.equal(rows[0].workspace_id, e.workspaceId);
      assert.equal(rows[0].synthetic, true); assert.equal(rows[0].status, 'active');
    }
    for (const [i, account] of accounts.entries()) {
      const member = (await sql('SELECT id,username,email,status,deleted_at,email_verified_at FROM member_user WHERE id=$1', [account.id])).rows;
      assert.equal(member.length, 1); assert.equal(member[0].username, account.username); assert.equal(member[0].email, account.email);
      assert.equal(member[0].status, 'active'); assert.equal(member[0].deleted_at, null); assert.ok(member[0].email_verified_at);
      assert.ok(typeof account.password === 'string' && account.password.length >= 32);
      const e = i < 3 ? a : b;
      const expected = fixture.memberships.find(x => x.memberId === account.id && x.workspaceId === e.workspaceId);
      const live = (await sql(`SELECT m.id,m.member_id,m.workspace_id,m.role_id,m.status,m.deleted_at,m.disabled_at,m.removed_at,
        r.code,r.status AS role_status,r.deleted_at AS role_deleted FROM client_workspace_membership m
        JOIN client_workspace_role r ON r.id=m.role_id WHERE m.member_id=$1 AND m.workspace_id=$2`, [account.id, e.workspaceId])).rows;
      assert.equal(live.length, 1); const row = live[0];
      assert.equal(row.member_id, expected.memberId); assert.equal(row.workspace_id, e.workspaceId); assert.equal(row.role_id, expected.roleId);
      assert.equal(row.code, 'ai-itrade-' + ['admin', 'operator', 'user'][i % 3]);
      assert.equal(row.status, 'active'); assert.equal(row.role_status, 'active');
      for (const key of ['deleted_at', 'disabled_at', 'removed_at', 'role_deleted']) assert.equal(row[key], null);
      assert.notEqual(row.id, account.id); assert.notEqual(row.id, e.workspaceId);
      memberships.set(i, row);
      const active = (await sql(`SELECT p.code FROM client_workspace_role_permission g JOIN client_workspace_permission p ON p.id=g.permission_id
        WHERE g.role_id=$1 AND g.deleted_at IS NULL AND p.status='active' AND p.deleted_at IS NULL`, [row.role_id])).rows;
      grants.set(i, new Set(active.map(x => x.code)));
    }
    // Cross-enterprise admin selection requires the pre-existing explicit B membership, never a claimed workspace header.
    const cross = (await sql(`SELECT role_id,status,deleted_at,disabled_at,removed_at FROM client_workspace_membership
      WHERE member_id=$1 AND workspace_id=$2`, [accounts[0].id, b.workspaceId])).rows;
    assert.equal(cross.length, 1); assert.equal(cross[0].role_id, fixture.memberships.find(x => x.memberId === accounts[0].id && x.workspaceId === b.workspaceId).roleId);
    assert.equal(cross[0].status, 'active'); for (const key of ['deleted_at', 'disabled_at', 'removed_at']) assert.equal(cross[0][key], null);
    const operates = i => grants.get(i).has('workspace.context.read') && grants.get(i).has('plugin.ai-itrade.enterprise.operate');
    assert.ok(operates(0));
    for (const i of [0, 1, 2, 4, 5]) assert.ok(grants.get(i).has('workspace.context.read'));
    pass('fixtures');

    const cachePath = resolve(config.directory, 'b8-campaign-sessions.json');
    let cache = { instanceId: owner.instanceId, sessions: {} };
    if (privateFile(cachePath, false)) {
      const saved = JSON.parse(readFileSync(cachePath, 'utf8'));
      assert.equal(saved.instanceId, owner.instanceId); assert.ok(saved.sessions && typeof saved.sessions === 'object'); cache = saved;
    }
    function saveCache() {
      config.assertPrivatePath(cachePath); privateFile(cachePath, false);
      config.privateJson(cachePath, cache); chmodSync(cachePath, 0o600);
    }
    async function request(name, target, expected, { member, method = 'GET', body, origin = webUrl, cookie } = {}, audit) {
      stage = name;
      const url = assertRequestTarget(target, method), cid = run + '-' + requests.length;
      const row = { name, cid, method, member, actual: null, audit, enterpriseId: body?.enterpriseId ?? new URL(url).searchParams.get('enterpriseId') };
      requests.push(row);
      const response = await withDB(async () => fetch(url, { method, redirect: 'error', signal: AbortSignal.timeout(20000),
        headers: { origin, 'content-type': 'application/json', 'x-correlation-id': cid,
          ...((cookie ?? sessions.get(member)) ? { cookie: cookie ?? sessions.get(member) } : {}) },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }) }));
      row.actual = response.status;
      const allowed = Array.isArray(expected) ? expected : [expected];
      verify('http-' + name, allowed.includes(response.status) && response.headers.get('x-correlation-id') === cid,
        { cid, counts: { actual: response.status } });
      if (response.status < 400 && target.startsWith(cp)) assert.match(response.headers.get('cache-control') ?? '', /private.*no-store/);
      const payload = await response.json();
      if (response.status >= 400) assert.equal(payload.data, null);
      if (audit && response.status >= 400) assert.equal(payload.error?.correlationId, cid);
      return { data: payload.data, response, cid };
    }
    async function login(i, force = false) {
      const id = accounts[i].id, cached = cache.sessions[id];
      if (!force && cached && cookiePattern.test(cached)) {
        const me = await request('cached-session-' + i, '/client/auth/me', [200, 401], { cookie: cached });
        if (me.response.status === 200) { assert.equal(me.data.id, id); sessions.set(i, cached); return; }
        delete cache.sessions[id]; saveCache();
      }
      verify('login-budget-' + loginCount, ++loginCount <= 6, { counts: { attempts: loginCount, maximum: 6 } });
      const result = await request('login-' + loginCount, '/client/auth/login', 200,
        { method: 'POST', body: { email: accounts[i].email, password: accounts[i].password } });
      assert.equal(result.data.id, id);
      const cookie = result.response.headers.getSetCookie().find(x => x.startsWith('ai_itrade_test_client_session='))?.split(';')[0];
      assert.ok(cookiePattern.test(cookie)); sessions.set(i, cookie); cache.sessions[id] = cookie; saveCache();
    }
    for (const i of [0, 1, 2, 4, 5]) await login(i);

    // Only the safe source identifiers are consumed from B7 evidence, never credentials/body/hash fields.
    let hints = [];
    const hintPath = resolve(localRoot, '.artifacts/itrade-test/B7-marketing-generation-http.json');
    if (existsSync(hintPath)) {
      assert.ok(!lstatSync(hintPath).isSymbolicLink() && lstatSync(hintPath).size < 1024 * 1024);
      const saved = JSON.parse(readFileSync(hintPath, 'utf8'));
      if (saved.status === 'PASS' && Array.isArray(saved.generated)) hints = saved.generated.flatMap(row =>
        [row.enterpriseId, row.taskId, row.generationId].every(x => typeof x === 'string' && idPattern.test(x))
          ? [{ enterpriseId: row.enterpriseId, taskId: row.taskId, generationId: row.generationId }] : []);
    }
    let serial = 0;
    async function pageItems(target, member, label) {
      const items = []; let page = 1, total;
      do {
        const p = (await request('source-' + label + '-' + serial++, target + '&page=' + page + '&pageSize=100', 200, { member })).data;
        assert.ok(Number.isSafeInteger(p.total) && p.total >= 0 && p.page === page && Array.isArray(p.items));
        if (total !== undefined) assert.equal(p.total, total); total = p.total;
        assert.ok(p.items.length > 0 || items.length === total); items.push(...p.items); assert.ok(items.length <= total);
        assert.ok(page++ <= 100, 'Source selection exceeds read budget');
      } while (items.length < total);
      return items;
    }
    async function sourceFor(e, ownerIndex, reader = 0) {
      const candidates = [...hints.filter(x => x.enterpriseId === e.id)];
      async function inspect(candidate) {
        // Evidence hints contain several owners. Discover the intended synthetic owner before
        // attempting a positive read with an ordinary user's real session.
        const owned = (await sql(`SELECT id FROM ai_itrade_scoped_record WHERE id=$1 AND project_id=$2 AND enterprise_id=$3
          AND owner_member_id=$4 AND kind='marketing-task' AND status='active' AND synthetic=true`,
        [candidate.taskId, base.projectId, e.id, accounts[ownerIndex].id])).rows;
        if (owned.length !== 1) return null;
        const task = (await request('source-task-' + serial++, tp + '/' + candidate.taskId + query(e.id), 200, { member: reader })).data;
        if (task.ownerMemberId !== accounts[ownerIndex].id) return null;
        assert.equal(task.enterpriseId, e.id); assert.equal(task.synthetic, true);
        const detail = (await request('source-version-' + serial++, gp + '/' + task.id + '/requests/' + candidate.generationId + query(e.id), 200, { member: reader })).data;
        assert.equal(detail.generation.recordId, task.id); assert.equal(detail.generation.enterpriseId, e.id);
        if (detail.generation.status !== 'succeeded' || !detail.versions.length) return null;
        const version = selectSavedVersion(detail);
        const source = { enterpriseId: e.id, taskId: task.id, generationId: detail.generation.id, resultRevision: version.revision,
          sourceTaskRevision: detail.generation.sourceRevision, text: version.text };
        const saved = (await sql(`SELECT g.project_id,g.enterprise_id,g.workspace_id,g.record_id,g.status,g.source_revision,
          v.text,v.ai_run_id,v.prompt_version,r.synthetic,r.owner_member_id FROM ai_itrade_marketing_generation g
          JOIN ai_itrade_marketing_result_version v ON v.generation_id=g.id AND v.revision=$2
          JOIN ai_itrade_scoped_record r ON r.id=g.record_id JOIN ai_itrade_marketing_task_version tv ON tv.record_id=r.id AND tv.revision=g.source_revision
          WHERE g.id=$1 AND g.ai_run_id=v.ai_run_id AND g.prompt_version=v.prompt_version AND r.status='active' AND r.kind='marketing-task'`,
        [source.generationId, source.resultRevision])).rows;
        assert.equal(saved.length, 1); assert.equal(saved[0].project_id, base.projectId); assert.equal(saved[0].workspace_id, e.workspaceId);
        assert.equal(saved[0].enterprise_id, e.id); assert.equal(saved[0].record_id, task.id); assert.equal(saved[0].synthetic, true);
        assert.equal(saved[0].owner_member_id, accounts[ownerIndex].id); assert.equal(saved[0].text, source.text);
        assert.equal(saved[0].source_revision, source.sourceTaskRevision); assert.equal(saved[0].status, 'succeeded');
        sourceSnapshots.push({ source, saved: saved[0] }); return source;
      }
      for (const candidate of candidates) { const source = await inspect(candidate); if (source) return source; }
      // No writes to tasks/results, no generation submission or refresh. All pagination is explicit.
      for (const task of await pageItems(tp + query(e.id), reader, 'tasks')) {
        if (task.ownerMemberId !== accounts[ownerIndex].id || !task.synthetic) continue;
        for (const generation of await pageItems(gp + '/' + task.id + query(e.id), reader, 'generations')) {
          if (generation.status !== 'succeeded' || generation.resultRevision < 1) continue;
          const source = await inspect({ taskId: task.id, generationId: generation.id }); if (source) return source;
        }
      }
      evidence.set('saved-sources', 'NOT_RUN'); throw new Error('Real saved source prerequisite missing');
    }
    const source = await sourceFor(a, 0), ownSource = await sourceFor(a, 2, 2), otherSource = await sourceFor(b, 0);
    assert.notEqual(source.taskId, ownSource.taskId); assert.notEqual(source.taskId, otherSource.taskId);
    pass('saved-sources');

    const campaignCounts = async () => (await sql(`SELECT
      (SELECT count(*)::int FROM ai_itrade_campaign WHERE project_id=$1 AND enterprise_id=ANY($2::text[])) AS campaigns,
      (SELECT count(*)::int FROM ai_itrade_campaign_version v JOIN ai_itrade_campaign c ON c.id=v.campaign_id
        WHERE c.project_id=$1 AND c.enterprise_id=ANY($2::text[])) AS versions`, [base.projectId, [a.id, b.id]])).rows[0];
    const originalCampaignCounts = await campaignCounts(), created = new Map();
    const meta = (action, s, campaignId, trust = 'parent') => ({ action: 'marketing-task.campaign-' + action,
      enterpriseId: s.enterpriseId, recordId: s.taskId, campaignId, trust });
    const postBody = (s, key = 'b8_' + randomUUID().replaceAll('-', '')) => ({ enterpriseId: s.enterpriseId, taskId: s.taskId,
      generationId: s.generationId, resultRevision: s.resultRevision, idempotencyKey: key, template: { ...templates[0] } });
    async function create(name, member, s, body = postBody(s), expected = 201, trust = 'parent') {
      const result = (await request(name, cp, expected, { member, method: 'POST', body }, meta('create', s, undefined, trust))).data;
      if (result) created.set(result.campaign.id, result.campaign.revision);
      return result;
    }
    async function read(name, member, s, id, expected = 200, trust = 'parent') {
      return (await request(name, cp + '/' + id + query(s.enterpriseId), expected, { member }, meta('read', s, id, trust))).data;
    }
    async function patch(name, member, s, id, revision, expected = 200, extraBody = {}, trust = 'parent') {
      const result = (await request(name, cp + '/' + id, expected, { member, method: 'PATCH',
        body: { enterpriseId: s.enterpriseId, expectedRevision: revision, template: { ...templates[1] }, ...extraBody } }, meta('update', s, id, trust))).data;
      if (result) { assert.ok(created.has(id)); created.set(id, result.campaign.revision); }
      return result;
    }
    const writer = operates(1) ? 1 : 0, input = postBody(source);
    const initial = await create('create-primary', writer, source, input);
    assertDetail(initial, source, templates[0], 1); assert.equal(initial.campaign.createdByMemberId, accounts[writer].id);
    const id = initial.campaign.id; assert.ok(idPattern.test(id)); pass('create', { recordId: source.taskId, campaignId: id, version: 1 });
    await group('idempotency', async () => {
      const retry = await create('same-key-retry', writer, source, input); assert.deepEqual(retry, initial);
      const concurrent = await Promise.allSettled([create('same-key-concurrent-a', writer, source, input), create('same-key-concurrent-b', writer, source, input)]);
      assert.ok(concurrent.every(x => x.status === 'fulfilled')); for (const result of concurrent) assert.deepEqual(result.value, initial);
      await create('same-key-different-body', writer, source, { ...input, template: templates[1] }, 409);
      await create('same-key-different-source', writer, ownSource, { ...postBody(ownSource), idempotencyKey: input.idempotencyKey }, 409);
    })();
    await group('list-detail', async () => {
      assert.deepEqual(await read('detail-primary', writer, source, id), initial);
      for (const member of [0, 1]) {
        const page = (await request('list-a-' + member, cp + query(a.id) + '&pageSize=100', 200, { member }, { action: 'marketing-task.campaign-list', trust: 'collection' })).data;
        assert.ok(page.items.some(x => x.id === id)); assert.ok(page.items.every(x => x.enterpriseId === a.id && x.status === 'draft' && x.synthetic));
      }
    })();
    let current;
    await group('update-history', async () => {
      current = await patch('save-v2', writer, source, id, 1); assertDetail(current, source, templates[1], 2);
      await patch('stale-version', writer, source, id, 1, 409);
      const history = (await request('history-v1-v2', cp + '/' + id + '/versions' + query(a.id), 200, { member: writer }, meta('versions', source, id))).data;
      assert.equal(history.campaignId, id); assert.equal(history.total, 2); assert.deepEqual(history.items.map(x => x.revision), [2, 1]);
      assert.deepEqual(history.items.map(x => x.template), [templates[1], templates[0]]);
      const latest = await create('retry-after-update', writer, source, input); assert.deepEqual(latest, current);
    })();
    const own = await create('create-user-owned-parent', 0, ownSource), other = await create('create-other-enterprise', 0, otherSource);
    assertDetail(own, ownSource, templates[0], 1); assertDetail(other, otherSource, templates[0], 1);
    await group('cross-enterprise', async () => {
      // Both denied IDs were just persisted under their actual parent; these are never random 404s.
      await read('existing-other-enterprise', 0, source, other.campaign.id, [403, 404], 'untrusted');
      await patch('existing-other-enterprise-update', 0, source, other.campaign.id, 1, [403, 404], {}, 'untrusted');
      await request('existing-other-enterprise-versions', cp + '/' + other.campaign.id + '/versions' + query(a.id), [403, 404], { member: 0 }, meta('versions', source, other.campaign.id, 'untrusted'));
      await read('other-enterprise-member', 1, otherSource, other.campaign.id, [403, 404], 'untrusted');
      await read('operator-b-existing', 4, otherSource, other.campaign.id);
      assert.equal((await sql('SELECT 1 FROM ai_itrade_record_assignment WHERE record_id=$1 AND member_id=$2', [otherSource.taskId, accounts[5].id])).rowCount, 0);
      await read('user-b-unassigned-existing', 5, otherSource, other.campaign.id, [403, 404]);
      const page = (await request('user-b-filtered-list', cp + query(b.id), 200, { member: 5 }, { action: 'marketing-task.campaign-list', trust: 'collection' })).data;
      assert.ok(!page.items.some(x => x.id === other.campaign.id));
      await create('cross-enterprise-source-tuple', 0, source, { ...postBody(source), generationId: otherSource.generationId }, 404);
    })();
    await group('cross-user', async () => {
      assert.equal((await sql('SELECT 1 FROM ai_itrade_record_assignment WHERE project_id=$1 AND enterprise_id=$2 AND record_id=$3 AND member_id=$4',
        [base.projectId, a.id, source.taskId, accounts[2].id])).rowCount, 0);
      await read('user-unassigned-existing', 2, source, id, [403, 404]);
      await patch('user-unassigned-update', 2, source, id, 2, [403, 404], {}, operates(2) ? 'parent' : 'untrusted');
      await create('user-unassigned-create', 2, source, postBody(source), [403, 404], operates(2) ? 'parent' : 'untrusted');
      await request('user-unassigned-versions', cp + '/' + id + '/versions' + query(a.id), [403, 404], { member: 2 }, meta('versions', source, id));
      const page = (await request('user-a-filtered-list', cp + query(a.id) + '&pageSize=100', 200, { member: 2 }, { action: 'marketing-task.campaign-list', trust: 'collection' })).data;
      assert.ok(!page.items.some(x => x.id === id)); assert.ok(page.items.some(x => x.id === own.campaign.id));
    })();
    await group('user-grants', async () => {
      assertDetail(await read('user-own-read', 2, ownSource, own.campaign.id), ownSource, templates[0], 1);
      await create('user-own-create-actual-grant', 2, ownSource, postBody(ownSource), operates(2) ? 201 : 403, operates(2) ? 'parent' : 'untrusted');
      await patch('user-own-update-actual-grant', 2, ownSource, own.campaign.id, 1, operates(2) ? 200 : 403, {}, operates(2) ? 'parent' : 'untrusted');
      if (!operates(1)) await create('operator-no-operate-grant', 1, source, postBody(source), 403, 'untrusted');
    })();
    await group('wrong-source', async () => {
      await create('wrong-existing-task', 0, ownSource, { ...postBody(ownSource), generationId: source.generationId }, 404);
      await create('wrong-existing-generation', 0, source, { ...postBody(source), generationId: ownSource.generationId }, 404);
      const revisions = (await sql('SELECT revision FROM ai_itrade_marketing_result_version WHERE generation_id=$1', [source.generationId])).rows.map(x => x.revision);
      const missing = Array.from({ length: 1000 }, (_, i) => i + 1).find(x => !revisions.includes(x)); assert.ok(missing);
      await create('unsaved-result-revision', 0, source, { ...postBody(source), resultRevision: missing }, 404);
    })();
    // An unsaved source must actually exist. Never fabricate succeeded/published/approved DB states.
    for (const task of await pageItems(tp + query(a.id), 0, 'unsaved-tasks')) {
      if (!task.synthetic) continue;
      const rows = await pageItems(gp + '/' + task.id + query(a.id), 0, 'unsaved-generation');
      const unsaved = rows.find(x => x.status !== 'succeeded' && x.resultRevision === 0);
      if (!unsaved) continue;
      const exists = (await sql(`SELECT g.id FROM ai_itrade_marketing_generation g JOIN ai_itrade_scoped_record r ON r.id=g.record_id
        WHERE g.id=$1 AND g.record_id=$2 AND g.enterprise_id=$3 AND g.project_id=$4 AND g.status<>'succeeded' AND g.result_revision=0
        AND r.synthetic=true AND NOT EXISTS (SELECT 1 FROM ai_itrade_marketing_result_version v WHERE v.generation_id=g.id)`,
      [unsaved.id, task.id, a.id, base.projectId])).rowCount;
      assert.equal(exists, 1);
      const s = { ...source, taskId: task.id, generationId: unsaved.id, resultRevision: 1 };
      await create('existing-unsaved-generation', 0, s, postBody(s), 404); pass('unsaved-source', { recordId: task.id }); break;
    }
    await group('strict-dto', async () => {
      for (const [index, extraBody] of [
        { projectId: base.projectId }, { workspaceId: a.workspaceId }, { ownerMemberId: accounts[0].id },
        { createdByMemberId: accounts[0].id }, { scope: { recordId: ownSource.taskId } }, { status: 'published' },
        { status: 'approved' }, { html: '<p>synthetic</p>' }, { unexpected: true },
        { template: { ...templates[0], html: '<p>synthetic</p>' } }, { template: { ...templates[0], css: 'body{}' } },
        { template: { ...templates[0], script: 'void 0' } }, { template: { ...templates[0], url: 'https://example.test' } },
        { template: { heading: ' ', body: 'x', ctaText: 'x' } }, { template: { ...templates[0], heading: 'x'.repeat(161) } },
        { template: { ...templates[0], body: 'x'.repeat(20001) } }, { template: { ...templates[0], ctaText: 'x'.repeat(81) } },
        { resultRevision: '1' }, { resultRevision: 0 }, { resultRevision: 1001 },
      ].entries()) await create('dto-create-' + index, writer, source, { ...postBody(source), ...extraBody }, 400, 'untrusted');
      for (const [index, extraBody] of [{ status: 'approved' }, { sourceText: 'forged' }, { taskId: ownSource.taskId },
        { ownerMemberId: accounts[2].id }, { scope: {} }, { expectedRevision: '2' }, { expectedRevision: 0 },
        { template: { ...templates[1], html: 'x' } }].entries()) await patch('dto-update-' + index, writer, source, id, 2, 400, extraBody, 'untrusted');
      for (const [index, suffix] of ['&scope=x', '&ownerMemberId=x', '&page=0', '&page=1e2', '&pageSize=101', '&pageSize=1&pageSize=2'].entries()) {
        await request('dto-query-' + index, cp + query(a.id) + suffix, 400, { member: writer }, { action: 'marketing-task.campaign-list', trust: 'collection' });
      }
    })();
    await group('origin', async () => {
      await request('untrusted-origin-create', cp, 403, { member: writer, method: 'POST', body: postBody(source), origin: 'http://untrusted.invalid' }, meta('create', source, undefined, 'untrusted'));
      await request('untrusted-origin-update', cp + '/' + id, 403, { member: writer, method: 'PATCH', origin: 'http://untrusted.invalid',
        body: { enterpriseId: a.id, expectedRevision: 2, template: templates[1] } }, meta('update', source, id, 'untrusted'));
      await request('anonymous-list', cp + query(a.id), 401, {}, { action: 'marketing-task.campaign-list', trust: 'collection' });
      await read('anonymous-existing-detail', undefined, source, id, 401, 'untrusted');
    })();

    // Extension scenarios and audit failure DDL are coordinator opt-ins, never implicit setup.
    if (options.fixtures) {
      const { fixtureScenarios } = await import('./scenarios.mjs');
      await fixtureScenarios({ sql, fixture, base, accounts, memberships, source, ownSource, id, writer, operates, read, patch, create, postBody,
        request, meta, cp, a, registerCleanup, cleanup, pass });
    }
    await group('relogin', async () => {
      const oldCookie = sessions.get(writer);
      await request('logout-writer', '/client/auth/logout', 200, { member: writer, method: 'POST' });
      sessions.delete(writer); delete cache.sessions[accounts[writer].id]; saveCache();
      await request('old-session-existing-draft', cp + '/' + id + query(a.id), 401, { cookie: oldCookie }, meta('read', source, id, 'untrusted'));
      await login(writer, true);
      assert.deepEqual(await read('relogin-restores-v2', writer, source, id), current);
      const history = (await request('relogin-restores-history', cp + '/' + id + '/versions' + query(a.id), 200, { member: writer }, meta('versions', source, id))).data;
      assert.deepEqual(history.items.map(x => x.template), [templates[1], templates[0]]);
    })();
    await group('persisted-versions', async () => {
      const stored = (await sql(`SELECT c.source_record_id,c.generation_id,c.result_revision,c.source_task_revision,c.source_text,c.status,c.revision,
        v.revision AS version,v.template FROM ai_itrade_campaign c JOIN ai_itrade_campaign_version v ON v.campaign_id=c.id WHERE c.id=$1 ORDER BY v.revision`, [id])).rows;
      assert.equal(stored.length, 2);
      for (const [index, row] of stored.entries()) {
        assert.equal(row.source_record_id, source.taskId); assert.equal(row.generation_id, source.generationId);
        assert.equal(row.result_revision, source.resultRevision); assert.equal(row.source_task_revision, source.sourceTaskRevision);
        assert.equal(row.source_text, source.text); assert.equal(row.status, 'draft'); assert.equal(row.revision, 2);
        assert.equal(row.version, index + 1); assert.deepEqual(row.template, templates[index]);
      }
      // Rollback-only direct mutation proves the original immutable version trigger, without changing history.
      await withDB(async db => {
        await fenced(db, 'BEGIN'); let refused = false;
        try { await fenced(db, 'UPDATE ai_itrade_campaign_version SET template=template WHERE campaign_id=$1 AND revision=1', [id]); }
        catch (error) { refused = ['55000', '23514'].includes(error.code); }
        finally { await fenced(db, 'ROLLBACK'); }
        assert.ok(refused);
      });
      assert.deepEqual(await read('after-immutable-rollback', writer, source, id), current);
    })();
    if (options.audit) {
      const { auditFaultScenario } = await import('./scenarios.mjs');
      await auditFaultScenario({ sql, base, a, source, id, writer, create, patch, postBody, read, current,
        run, requests, registerCleanup, cleanup, pass });
    }
    await group('rejection-no-writes', async () => {
      const after = await campaignCounts();
      assert.equal(after.campaigns, originalCampaignCounts.campaigns + created.size);
      assert.equal(after.versions, originalCampaignCounts.versions + [...created.values()].reduce((sum, revision) => sum + revision, 0));
    })();
    await group('original-audit', async () => {
      for (const req of requests.filter(x => x.audit)) {
        const rows = (await sql(`SELECT module,action,status,method,user_id,workspace_id,resource_type,resource_id,
          request_summary,before_data,after_data,error_message FROM audit_log WHERE request_summary->>'correlationId'=$1`, [req.cid])).rows;
        const expected = req.audit, row = rows[0];
        let ok = rows.length === 1 && auditMatches(row, expected, req, { projectId: base.projectId,
          enterpriseId: req.enterpriseId, workspaceId: fixture.enterprises.find(e => e.id === req.enterpriseId)?.workspaceId,
          memberId: accounts[req.member]?.id });
        const serialized = JSON.stringify(row);
        for (const secret of [...accounts.map(x => x.password), ...sessions.values(), ...sourceSnapshots.map(x => x.source.text), ...templates.flatMap(x => Object.values(x))]) {
          if (secret && serialized.includes(secret)) ok = false;
        }
        verify('audit-' + req.name, ok, { cid: req.cid, counts: { rows: rows.length } });
      }
    })();
  } catch {
    // Errors can contain SQL parameters, source text or credentials. Only authored stage labels survive.
    evidence.set('failed-' + stage.slice(0, 100), 'FAIL');
  } finally {
    let cleanupOk = true;
    for (const entry of [...cleanups].reverse()) {
      try { await cleanup(entry); } catch { cleanupOk = false; }
    }
    evidence.set('cleanup', cleanupOk ? 'PASS' : 'FAIL');
    if (sql && initialCounts) {
      try {
        const final = (await sql(`SELECT (SELECT count(*)::int FROM ai_agent_run) AS runs,
          (SELECT count(*)::int FROM ai_evaluation_budget_reservation) AS reservations`)).rows[0];
        evidence.set('no-model-runs', final.runs === initialCounts.runs && final.reservations === initialCounts.reservations ? 'PASS' : 'FAIL',
          { counts: { runsBefore: initialCounts.runs, runsAfter: final.runs, reservationsBefore: initialCounts.reservations, reservationsAfter: final.reservations } });
      } catch { evidence.set('no-model-runs', 'FAIL'); }
      try {
        for (const { source, saved } of sourceSnapshots) {
          const rows = (await sql(`SELECT g.project_id,g.enterprise_id,g.workspace_id,g.record_id,g.status,g.source_revision,
            v.text,v.ai_run_id,v.prompt_version,r.synthetic,r.owner_member_id FROM ai_itrade_marketing_generation g
            JOIN ai_itrade_marketing_result_version v ON v.generation_id=g.id AND v.revision=$2
            JOIN ai_itrade_scoped_record r ON r.id=g.record_id WHERE g.id=$1`, [source.generationId, source.resultRevision])).rows;
          assert.deepEqual(rows, [saved]);
        }
        if (sourceSnapshots.length === 3) pass('source-unchanged');
      } catch { evidence.set('source-unchanged', 'FAIL'); }
    }
    if (lockClient) {
      try { lockClient.release(); await lockClient.done; assert.ok(!lockClient.failed); } catch { evidence.set('cleanup', 'FAIL'); }
    }
  }
  const result = evidence.result();
  // The artifact schema is constructed exclusively by makeEvidence; no runtime object is serialized.
  try {
    const path = resolve(localRoot, artifactName);
    for (const dir of [resolve(localRoot, '.artifacts'), dirname(path)]) {
      assert.ok(!lstatSync(dir, { throwIfNoEntry: false })?.isSymbolicLink()); mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
    assert.ok(!lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink());
    writeFileSync(path, JSON.stringify(result, null, 2) + '\n', { mode: 0o600 }); chmodSync(path, 0o600);
  } catch { evidence.set('artifact-write', 'FAIL'); }
  return evidence.result();
}
