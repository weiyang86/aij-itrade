// This module is itself import-pure. Only createRuntime, reached after explicit --execute,
// loads the ORIGINAL guarded config/credentials/session/database helpers.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { AGENT, ARTIFACT, LIMITS, PROMPT, assertBudget, assertHttpCapacity, identifier } from './plan.mjs';

export function assertTarget(identity, values, owner, h) {
  const url = new URL(values.TEST_DATABASE_URL);
  assert.equal(url.protocol, 'postgresql:'); assert.equal(url.hostname, '127.0.0.1'); assert.equal(url.port, '55440');
  assert.equal(url.pathname, '/ai_itrade_test'); assert.equal(decodeURIComponent(url.username), 'ai_itrade_test');
  assert.equal(url.search, '?schema=public'); assert.equal(url.hash, ''); assert.ok(!values.DATABASE_URL);
  assert.equal(values.NEXT_PUBLIC_API_URL, 'http://127.0.0.1:4776/api'); assert.equal(values.WEB_URL, 'http://127.0.0.1:4775');
  assert.equal(values.APP_ENV, 'test'); assert.equal(identity.database, 'ai_itrade_test');
  assert.equal(identity.user, 'ai_itrade_test'); assert.equal(identity.sessionUser, 'ai_itrade_test'); assert.equal(identity.serverPort, 5432);
  assert.equal(owner.instanceId, h.owner.instanceId); assert.equal(owner.repository, h.root); assert.equal(owner.environment, 'test');
  assert.equal(values.AI_CENTER_MAX_REQUESTS, '32');
}

export async function createRuntime() {
  const [{ createB9TestHttp }, { withTestDatabase }, fs, cp] = await Promise.all([
    import('../b9-test-http.mjs'), import('../test-database.mjs'), import('node:fs'), import('node:child_process'),
  ]);
  const h = await createB9TestHttp(), [a, b] = h.fixture.enterprises;
  // Retain original HTTP implementation; only add a fail-closed invocation ceiling.
  for (const name of ['client', 'anonymous']) {
    const original = h[name];
    h[name] = (...args) => { assertHttpCapacity(h.requests); return original(...args); };
  }
  assert.equal(a.synthetic, true); assert.equal(b.synthetic, true); assert.notEqual(a.workspaceId, b.workspaceId);
  for (const index of [0, 1, 2, 4]) identifier(h.actor(index).id);
  assert.equal(new Set([0, 1, 2, 4].map(i => h.actor(i).id)).size, 4);
  const marker = 'b11k' + randomUUID().replaceAll('-', '').slice(0, 16);
  const scope = { enterpriseA: a.id, enterpriseB: b.id, workspaceA: a.workspaceId, forgedEnterprise: marker + '_absent' };
  const artifact = resolve(h.root, ARTIFACT);
  cp.execFileSync('git', ['check-ignore', '--quiet', artifact], { cwd: h.root, stdio: 'ignore' });
  const checked = operation => withTestDatabase(async (db, identity, values, owner) => {
    assertTarget(identity, values, owner, h);
    // No tool SQL DML exists. All product writes use the existing HTTP owner, not a test SQL shortcut.
    // This additional read-only transaction also prevents accidental mutation in future adapters.
    await db.query('BEGIN READ ONLY');
    try {
      await db.query("SET LOCAL TIME ZONE 'UTC'");
      const result = await operation(db, values); await db.query('COMMIT'); return result;
    } catch (error) { await db.query('ROLLBACK'); throw error; }
  });
  const rows = (statement, parameters = []) => {
    assert.match(statement, /^\s*SELECT\b/i);
    return checked(async db => (await db.query(statement, parameters)).rows);
  };
  const require = createRequire(resolve(h.root, 'apps/api/package.json'));
  require('ts-node').register({ project: resolve(h.root, 'apps/api/tsconfig.json'), transpileOnly: true });
  const { parseKnowledgeCsv: parseCsv } = require(resolve(h.root, 'apps/api/src/plugins/aij-ai/knowledge-csv-parser.ts'));
  async function preflight() {
    await checked(async db => {
      assert.equal((await db.query("SELECT id FROM project_profile WHERE id=$1 AND code='ai-itrade-test' AND status='active' AND deleted_at IS NULL", [h.projectId])).rowCount, 1);
      for (const enterprise of [a, b]) {
        assert.equal((await db.query(`SELECT id FROM ai_itrade_enterprise WHERE id=$1 AND project_id=$2 AND workspace_id=$3
          AND status='active' AND synthetic=true`, [enterprise.id, h.projectId, enterprise.workspaceId])).rowCount, 1);
      }
      assert.equal((await db.query('SELECT id FROM ai_itrade_enterprise WHERE id=$1', [scope.forgedEnterprise])).rowCount, 0);
      const columns = (await db.query(`SELECT table_name,column_name FROM information_schema.columns WHERE table_schema='public'
        AND table_name IN ('ai_knowledge_document','ai_knowledge_question','ai_knowledge_document_version')`)).rows;
      for (const [table, names] of [['ai_knowledge_document', ['application_code', 'application_scope_id', 'revision']],
        ['ai_knowledge_question', ['application_code', 'application_scope_id', 'application_context', 'ai_run_id']],
        ['ai_knowledge_document_version', ['document_id', 'revision', 'content']]]) {
        if (names.some(name => !columns.some(row => row.table_name === table && row.column_name === name))) {
          throw Object.assign(new Error(), { code: 'NOT_CONNECTED', surface: 'original owner application/version schema' });
        }
      }
      for (const [index, workspace] of [[0, a.workspaceId], [1, a.workspaceId], [2, a.workspaceId], [4, b.workspaceId]]) {
        const found = (await db.query(`SELECT r.code FROM client_workspace_membership m JOIN client_workspace_role r
          ON r.id=m.role_id AND r.workspace_id=m.workspace_id WHERE m.workspace_id=$1 AND m.member_id=$2
          AND m.status='active' AND m.deleted_at IS NULL AND m.disabled_at IS NULL AND m.removed_at IS NULL
          AND r.status='active' AND r.deleted_at IS NULL`, [workspace, h.actor(index).id])).rows;
        assert.equal(found.length, 1); assert.equal(found[0].code, 'ai-itrade-' + ({ 0: 'admin', 1: 'operator', 2: 'user', 4: 'operator' })[index]);
      }
      const cross = await db.query(`SELECT id FROM client_workspace_membership WHERE workspace_id=$1 AND member_id=$2
        AND status='active' AND deleted_at IS NULL AND disabled_at IS NULL AND removed_at IS NULL`, [a.workspaceId, h.actor(4).id]);
      assert.equal(cross.rowCount, 0, 'Boperator must have no active A membership');
    });
  }
  async function accounting() {
    return checked(async db => {
      const [budget] = (await db.query(`SELECT b.limit_nanos::text AS "hardLimitNanos",b.used_nanos::text AS "usedNanos",
        count(q.id)::int AS reservations,count(q.id) FILTER(WHERE q.created_at AT TIME ZONE 'UTC'>=$2::timestamptz)::int AS "batchSlots"
        FROM ai_evaluation_budget_run b LEFT JOIN ai_evaluation_budget_reservation q ON q.run_id=b.id
        WHERE b.project_id=$1 AND b.run_key='application:2026-11' GROUP BY b.id`, [h.projectId, '2026-11-29T12:01:26Z'])).rows;
      assert.ok(budget, 'Original monthly budget must already exist');
      const [count] = (await db.query(`SELECT count(*)::int AS runs,count(*) FILTER(WHERE attempted_at IS NOT NULL)::int AS attempted,
        coalesce(array_agg(id ORDER BY id) FILTER(WHERE status='unknown'),'{}') AS "unknownRunIds" FROM ai_agent_run WHERE project_id=$1`, [h.projectId])).rows;
      const result = { ...budget, ...count }; assertBudget(result); return result;
    });
  }
  async function questionsReady() {
    await checked(async (db, values) => {
      assert.ok(JSON.parse(values.AI_CENTER_PRIVATE_AGENT_CODES).includes(AGENT));
      assert.match(JSON.parse(values.AI_CENTER_PRIVATE_SNAPSHOT_HASHES)[AGENT], /^[a-f0-9]{64}$/);
      const [row] = (await db.query(`SELECT config_value AS catalog FROM scoped_config WHERE scope='project' AND scope_id=$1
        AND plugin_code='aij-ai' AND config_key='ai.center.catalog' AND status='active' AND deleted_at IS NULL`, [h.projectId])).rows;
      const catalog = typeof row?.catalog === 'string' ? JSON.parse(row.catalog) : row?.catalog;
      const agent = catalog?.agents?.find(item => item.code === AGENT); assert.ok(agent && agent.enabled && agent.published);
      assert.ok(agent.instructions.includes(PROMPT)); assert.deepEqual(agent.inputFields, ['questionText', 'evidenceJson']);
      const model = catalog.models.find(item => item.code === agent.modelCode); assert.ok(model && model.maxOutputTokens <= 1500);
      assert.ok(BigInt(catalog.monthlyBudgetNanos) <= BigInt(LIMITS.nanos));
    });
    assertBudget(await accounting(), LIMITS.questions);
  }
  async function assertDocument(doc, revision) {
    // These original columns are timestamp WITHOUT time zone, stored as UTC by
    // Prisma. Project root's pg parser otherwise interprets them in host CST.
    const found = await rows(`SELECT id,content,status,revision,updated_at AT TIME ZONE 'UTC' AS "updatedAt" FROM ai_knowledge_document
      WHERE id=$1 AND workspace_id=$2 AND application_code='ai-itrade' AND application_scope_id=$3 AND created_by_member_id=$4 AND deleted_at IS NULL`,
    [doc.id, a.workspaceId, a.id, h.actor(1).id]);
    assert.equal(found.length, 1); assert.equal(found[0].revision, revision); assert.equal(found[0].content, doc.content);
    assert.equal(found[0].status, doc.status); assert.equal(found[0].updatedAt.toISOString(), doc.updatedAt);
    const versions = await rows('SELECT revision,content FROM ai_knowledge_document_version WHERE document_id=$1 ORDER BY revision', [doc.id]);
    assert.deepEqual(versions.map(v => v.revision), Array.from({ length: revision }, (_, i) => i + 1));
    assert.equal(versions.at(-1).content, doc.content);
  }
  async function assertOwnerAudit(id, cid) {
    const audits = await rows(`SELECT id FROM audit_log WHERE module='aij-ai' AND resource_id=$1 AND user_id=$2
      AND workspace_id=$3 AND status='success' AND request_summary->>'correlationId'=$4
      AND after_data->>'applicationCode'='ai-itrade' AND after_data->>'applicationScopeId'=$5`, [id, h.actor(1).id, a.workspaceId, cid, a.id]);
    assert.ok(audits.length > 0, 'Original owner audit and request CID must agree');
  }
  async function questionBinding(id, documents, answered = false, expected) {
    const [q] = await rows(`SELECT id,workspace_id AS "workspaceId",member_id AS "memberId",application_code AS "applicationCode",
      application_scope_id AS "enterpriseId",application_context AS context,ai_run_id AS "runId",runtime_job_id AS "jobId",trace_id AS "traceId",
      status,answer,created_at AT TIME ZONE 'UTC' AS "createdAt",content_purged_at AS "purgedAt",citations,query,idempotency_key_hash AS "keyHash",
      request_fingerprint AS fingerprint FROM ai_knowledge_question WHERE id=$1 AND deleted_at IS NULL`, [id]);
    assert.ok(q); assert.equal(q.workspaceId, a.workspaceId); assert.equal(q.memberId, h.actor(1).id);
    assert.equal(q.applicationCode, 'ai-itrade'); assert.equal(q.enterpriseId, a.id); assert.equal(q.context.projectId, h.projectId);
    assert.equal(q.context.enterpriseId, a.id); assert.equal(q.context.claims.sub, h.actor(1).id); assert.equal(q.purgedAt, null);
    if (expected) {
      const digest = value => createHash('sha256').update(value).digest('hex');
      assert.equal(q.query, expected.query); assert.equal(q.fingerprint, digest(expected.query));
      assert.equal(q.keyHash, digest(JSON.stringify([a.workspaceId, 'ai-itrade', a.id, h.actor(1).id, expected.idempotencyKey])));
    }
    assert.equal(q.context.promptVersion, PROMPT); identifier(q.runId); identifier(q.jobId);
    assert.ok(q.context.sources.length >= 2, 'At least two sources are required to test ALL-source revalidation');
    for (const source of q.context.sources) {
      const doc = documents.get(source.documentId); assert.ok(doc); assert.equal(source.updatedAt, doc.updatedAt);
      await assertDocument(doc, source.revision);
      const citation = q.citations.find(item => item.documentId === doc.id); assert.ok(citation);
      assert.deepEqual(source.locations, citation.locations.map(({ start, end }) => ({ start, end })));
    }
    const runRows = await rows(`SELECT r.id,r.status,r.job_id AS "jobId",j.id AS "actualJobId",j.workspace_id AS "jobWorkspace",
      r.attempted_at AS "attemptedAt",r.output,r.input,j.payload->>'runId' AS "payloadRunId",j.scope_id AS "jobProjectId",
      j.plugin_code AS "jobPlugin",j.max_attempts AS "maxAttempts",t.id AS "traceId",t.status AS "traceStatus",t.cost_source AS "costSource",
      t.prompt_tokens AS "promptTokens",t.completion_tokens AS "completionTokens",
      t.cost_amount_nanos::text AS "supplierNanos",t.cost_currency AS "supplierCurrency"
      FROM ai_agent_run r JOIN runtime_job j ON j.id=r.job_id LEFT JOIN ai_execution_trace t ON t.job_id=j.id AND t.project_id=r.project_id
      WHERE r.id=$1 AND r.project_id=$2 AND r.workspace_id=$3 AND r.member_id=$4 AND r.agent_code=$5 ORDER BY t.attempt`,
    [q.runId, h.projectId, a.workspaceId, h.actor(1).id, AGENT]);
    assert.ok(runRows.length > 0); assert.ok(runRows.every(run => run.jobId === q.jobId && run.actualJobId === q.jobId && run.jobWorkspace === a.workspaceId
      && run.payloadRunId === q.runId && run.jobProjectId === h.projectId && run.jobPlugin === 'aij-ai' && run.maxAttempts === 1));
    if (answered) {
      assert.equal(q.status, 'answered');
      const accepted = runRows.find(run => run.status === 'succeeded' && run.traceId === q.traceId && run.traceStatus === 'succeeded' && run.attemptedAt);
      assert.ok(accepted); assert.equal(accepted.input.questionText, q.query);
      assert.equal(typeof accepted.output, 'string');
      const output = JSON.parse(accepted.output); assert.equal(typeof output.answer, 'string');
      assert.equal(q.answer, output.answer.trim());
      await assertOwnerAudit(id, (await rows(`SELECT request_summary->>'correlationId' AS cid FROM audit_log WHERE resource_id=$1
        AND module='aij-ai' AND action='ai_knowledge_question_settled' AND status='success' ORDER BY created_at DESC LIMIT 1`, [id]))[0]?.cid);
    }
    return { questionId: id, runId: q.runId, jobId: q.jobId, traceId: q.traceId,
      status: q.status, sources: q.context.sources.map(s => ({ documentId: s.documentId, revision: s.revision, updatedAt: s.updatedAt })),
      supplier: runRows.map(run => ({ traceId: run.traceId, status: run.traceStatus, costSource: run.costSource,
        supplierNanos: run.supplierNanos, supplierCurrency: run.supplierCurrency,
        promptTokens: run.promptTokens, completionTokens: run.completionTokens })) };
  }
  return { h, scope, marker, parseCsv, evidenceKind: 'REAL_HTTP_ORIGINAL_OWNER', preflight, accounting, questionsReady,
    assertDocument, assertOwnerAudit, questionBinding,
    assertAbsentCode: async code => {
      const absent = await rows('SELECT id FROM ai_knowledge_document WHERE workspace_id=$1 AND document_code=$2', [a.workspaceId, code]);
      assert.equal(absent.length, 0, 'Rejected create must leave no original-owner document row');
    },
    genericCount: async () => (await rows(`SELECT count(*)::int AS n FROM ai_knowledge_document WHERE workspace_id=$1
      AND application_code IS NULL AND deleted_at IS NULL`, [a.workspaceId]))[0].n,
    assertUnknownPreserved: async before => {
      if (!before.unknownRunIds.length) return;
      const unchanged = await rows("SELECT id FROM ai_agent_run WHERE project_id=$1 AND id=ANY($2::text[]) AND status='unknown'", [h.projectId, before.unknownRunIds]);
      assert.equal(unchanged.length, before.unknownRunIds.length);
    },
    assertGateAudits: async requests => {
      const business = requests.filter(row => row.path.startsWith('/client/plugins/ai-itrade/')
        && !(row.status === 404 && /_(versions_probe|old_source_version|import_|question_submit_|refresh_)/.test(row.name)));
      if (!business.length) return;
      const audits = await rows(`SELECT request_summary->>'correlationId' AS cid,status FROM audit_log
        WHERE module='ai-itrade-business' AND request_summary->>'correlationId'=ANY($1::text[])`,
      [business.map(row => row.correlationId)]);
      const seen = new Set(audits.map(row => row.cid + ':' + row.status));
      for (const row of business) assert.ok(seen.has(row.correlationId + ':' + (row.status < 400 ? 'success' : 'failed')),
        'Successful and denied requests require original Gate audit');
    },
    delay: ms => new Promise(done => setTimeout(done, ms)),
    persist: report => {
      cp.execFileSync('git', ['check-ignore', '--quiet', artifact], { cwd: h.root, stdio: 'ignore' });
      const parent = resolve(h.root, '.artifacts/itrade-test');
      fs.mkdirSync(parent, { recursive: true, mode: 0o700 });
      assert.equal(fs.realpathSync(parent), parent, 'Evidence directory must not be symlinked');
      if (fs.existsSync(artifact)) assert.ok(fs.lstatSync(artifact).isFile() && !fs.lstatSync(artifact).isSymbolicLink());
      fs.writeFileSync(artifact, JSON.stringify(report, null, 2) + '\n', { mode: 0o600 }); fs.chmodSync(artifact, 0o600);
    } };
}
