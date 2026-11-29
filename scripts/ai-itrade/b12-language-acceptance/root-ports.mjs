// Imported ONLY by an explicit root --execute. Reuses the original isolated-test guard/session/HTTP owner.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { promisify } from 'node:util';
import { sha256 } from './acceptance.mjs';

export async function createRootPorts(session) {
  assert.match(session, /^[a-z0-9-]{1,16}$/);
  const { createB9TestHttp } = await import('../b9-test-http.mjs');
  const h = await createB9TestHttp();
  return createPortsFromOriginalHelper(h, session);
}

// Explicit helper/plan ports permit contract tests without loading the real helper or private state.
export async function createPortsFromOriginalHelper(h, session, { planOriginal } = {}) {
  assert.match(session, /^[a-z0-9-]{1,16}$/);
  const enterprise = h.fixture.enterprises[0], actor = h.actor(0);
  assert.ok(enterprise.id && enterprise.workspaceId && actor.id);
  const fileName = `B12-languages-${session}.json`, checkpointPath = resolve(h.directory, fileName);
  const context = { projectId: h.projectId, enterpriseId: enterprise.id, workspaceId: enterprise.workspaceId, memberId: actor.id };
  const base = '/client/plugins/ai-itrade', tasks = base + '/marketing-tasks', gen = base + '/marketing-generation';
  const q = new URLSearchParams({ enterpriseId: enterprise.id }).toString();
  let sequence = 0;
  // The original helper bounds each HTTP call to 30s, validates CID/no-store/JSON/envelopes, and never logs cookies.
  async function call(path, expected = 200, options = {}) {
    return (await h.client(0, 'b12_language_' + (++sequence), path, expected, options)).data;
  }
  const request = (recordId, generationId) => `${gen}/${recordId}/requests/${generationId}`;
  const query = (text, parameters = []) => h.sql({ text, query_timeout: 10000 }, parameters);
  await h.login(0);
  return {
    context, checkpointPath,
    load: async () => {
      if (!existsSync(checkpointPath)) return null;
      const info = lstatSync(checkpointPath);
      assert.ok(info.isFile() && !info.isSymbolicLink() && (info.mode & 0o077) === 0 && info.size <= 2 ** 20);
      const value = JSON.parse(readFileSync(checkpointPath, 'utf8'));
      assert.equal(value.instanceId, h.owner.instanceId); assert.equal(value.projectId, h.projectId);
      return value;
    },
    save: async value => h.persist(fileName, value),
    admission: planOriginal ?? (async () => {
      // Invoke the existing admission/ledger script before EVERY submit. Never implement a second money calculation.
      const { stdout } = await promisify(execFile)(process.execPath, ['scripts/ai-itrade/b12-model-configuration.mjs', 'plan'],
        { cwd: h.root, timeout: 30000, maxBuffer: 2 ** 20 });
      return JSON.parse(stdout.trim());
    }),
    createTask: body => call(tasks, 201, { method: 'POST', body }),
    taskDetail: recordId => call(`${tasks}/${recordId}?${q}`),
    taskVersions: recordId => call(`${tasks}/${recordId}/versions?${q}`),
    findTasks: async product => {
      const found = [];
      for (let page = 1; page <= 10; page++) {
        const value = await call(`${tasks}?${q}&page=${page}&pageSize=100`);
        found.push(...value.items.filter(task => task.draft.product === product && task.ownerMemberId === actor.id));
        if (page * 100 >= value.total) return found;
      }
      throw new Error('Bounded source recovery exhausted');
    },
    list: recordId => call(`${gen}/${recordId}?${q}&page=1&pageSize=100`),
    detail: (recordId, generationId) => call(request(recordId, generationId) + '?' + q),
    submit: (recordId, body) => call(`${gen}/${recordId}`, 201, { method: 'POST', body }),
    refresh: (recordId, generationId) => call(request(recordId, generationId) + '/refresh', 201,
      { method: 'POST', body: { enterpriseId: enterprise.id } }),
    saveResult: (recordId, generationId, body) => call(request(recordId, generationId) + '/result', 200, { method: 'PATCH', body }),
    exportVersion: (recordId, generationId, revision) => call(request(recordId, generationId) + `/versions/${revision}/export?${q}`),
    inspect: async generationId => {
      // Read only explicit synthetic bindings and original Run/Trace columns, never secrets or full snapshots/headers.
      const { rows } = await query(`SELECT g.id,g.project_id AS "projectId",g.enterprise_id AS "enterpriseId",
        g.workspace_id AS "workspaceId",g.record_id AS "recordId",g.source_revision AS "sourceRevision",
        g.requester_member_id AS "requesterMemberId",g.language,g.idempotency_key AS "idempotencyKey",
        g.prompt_version AS "promptVersion",g.ai_run_id AS "runId",r.id AS "originalRunId",
        r.project_id AS "runProjectId",r.workspace_id AS "runWorkspaceId",r.member_id AS "runMemberId",
        r.idempotency_key AS "runIdempotencyKey",r.agent_code AS "agentCode",r.job_id AS "jobId",r.status AS "runStatus",
        r.input,r.output,r.snapshot->'model'->>'code' AS "modelCode",r.snapshot->'provider'->>'code' AS "providerCode",
        r.snapshot->'model'->>'maxOutputTokens' AS "maxOutputTokens",
        split_part(r.snapshot->'agent'->>'instructions', chr(10), 1) AS "promptLine"
        FROM ai_itrade_marketing_generation g LEFT JOIN ai_agent_run r ON r.id=g.ai_run_id AND r.project_id=g.project_id
        WHERE g.id=$1 AND g.project_id=$2 AND g.enterprise_id=$3 AND g.workspace_id=$4 AND g.requester_member_id=$5`,
      [generationId, context.projectId, context.enterpriseId, context.workspaceId, context.memberId]);
      assert.equal(rows.length, 1); const row = rows[0];
      const traces = row.jobId ? (await query(`SELECT id,project_id AS "projectId",job_id AS "jobId",attempt,status,
        capability_code AS "capabilityCode",model_code AS "modelCode",provider_code AS "providerCode",
        completion_tokens AS "completionTokens" FROM ai_execution_trace
        WHERE project_id=$1 AND job_id=$2 ORDER BY attempt LIMIT 9`, [context.projectId, row.jobId])).rows : [];
      const bindingKeys = ['id', 'projectId', 'enterpriseId', 'workspaceId', 'recordId', 'sourceRevision', 'requesterMemberId',
        'language', 'idempotencyKey', 'promptVersion', 'runId'];
      return { binding: Object.fromEntries(bindingKeys.map(key => [key, row[key]])), run: {
        id: row.originalRunId, projectId: row.runProjectId, workspaceId: row.runWorkspaceId, memberId: row.runMemberId,
        idempotencyKey: row.runIdempotencyKey, agentCode: row.agentCode, jobId: row.jobId, status: row.runStatus,
        input: row.input, modelCode: row.modelCode, providerCode: row.providerCode, maxOutputTokens: Number(row.maxOutputTokens),
        // The original AiCenterProvider already redacts text before persisting Run output. Compare its trimmed digest only.
        outputSha256: typeof row.output === 'string' ? sha256(row.output.trim()) : null,
        promptVersion: row.promptLine?.startsWith('Prompt version: ') ? row.promptLine.slice(16).replace(/\.$/, '') : null }, traces };
    },
    sleep: ms => new Promise(done => setTimeout(done, ms)),
  };
}
