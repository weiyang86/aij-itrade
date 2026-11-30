// Root-only test rollout. Original server permissions still determine every returned entry.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseEnv, isDeepStrictEqual } from 'node:util';
import { loadTestState, paths, root } from './test-config.mjs';
import { withTestDatabase } from './test-database.mjs';
assert.equal(process.argv.length, 3); const action = process.argv[2]; assert.ok(['plan', 'enable'].includes(action));
try {
  const { values } = loadTestState();
  const proofFiles = ['B13-sharing-http.json', 'B13-access-http.json', 'B13-boundaries-http.json', 'B13-source-lifecycle-http.json'];
  for (const file of proofFiles) assert.equal(JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test', file), 'utf8')).status, 'PASS');
  const result = await withTestDatabase(async (db, identity) => {
    const { rows: [project] } = await db.query("SELECT id FROM project_profile WHERE code='ai-itrade-test' AND environment='test' AND status='active' AND deleted_at IS NULL"); assert.ok(project);
    const { rows: [sources] } = await db.query(`SELECT count(*)::int AS n FROM ai_itrade_trade_news_source s JOIN ai_knowledge_document d ON d.id=s.source_document_id
      WHERE s.project_id=$1 AND d.application_code='ai-itrade' AND d.status='active' AND d.deleted_at IS NULL AND d.revision=s.source_revision`, [project.id]); assert.ok(sources.n >= 3);
    assert.equal((await db.query("SELECT id FROM ai_agent_run WHERE project_id=$1 AND status IN ('queued','running')", [project.id])).rowCount, 0);
    const keys = ['AI_ITRADE_TRADE_NEWS_ENABLED', 'AI_ITRADE_KNOWLEDGE_SHARING_ENABLED'];
    const before = readFileSync(paths.env, 'utf8'); assert.ok(isDeepStrictEqual(parseEnv(before), values));
    const after = before.split(/\r?\n/).filter(line => !keys.some(key => new RegExp('^\\s*(?:export\\s+)?' + key + '\\s*=').test(line))).join('\n').trimEnd()
      + '\n' + keys.map(key => key + '=true').join('\n') + '\n';
    const parsed = parseEnv(after), unrelated = input => Object.fromEntries(Object.entries(input).filter(([key]) => !keys.includes(key)));
    assert.ok(isDeepStrictEqual(unrelated(values), unrelated(parsed)), 'Unrelated private configuration changed');
    const restartRequired = keys.some(key => values[key] !== 'true');
    if (action === 'enable' && restartRequired) writeFileSync(paths.env, after, { mode: 0o600 });
    loadTestState(); return { status: 'PASS', action, identity, flags: Object.fromEntries(keys.map(key => [key, true])), restartRequired,
      apiSuccessAndDenialProofs: proofFiles, credentialValuesReported: false, unrelatedConfigurationPreserved: true };
  });
  console.log(JSON.stringify(result));
} catch (error) { console.error(JSON.stringify({ status: 'REJECTED', action, reason: error.code ?? error.message?.split('\n')[0] })); process.exitCode = 1; }
