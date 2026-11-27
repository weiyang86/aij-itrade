import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root, loadTestState } from '../../ai-itrade/test-config.mjs';
import { withTestDatabase } from '../../ai-itrade/test-database.mjs';
import { readSyntheticCredentials } from '../../ai-itrade/test-seed.mjs';

const gates = [
  ['IT-005-A', 'run-QBHGAp', '5733fce5a5168291c2eff43e40b88193d168416f', ['apps/api/prisma/schema.prisma', 'apps/api/prisma/migrations/20261127120000_ai_itrade_enterprise_ownership', 'apps/api/src/plugins/ai-itrade/enterprise-repository.ts', 'packages/contracts/src/ai-itrade.ts']],
  ['IT-005-B', 'run-46Ol9P', '601e4c3d825aee3c5903fa7fbf2c9e4a0e525857', ['scripts/ai-itrade/enterprise-fixtures', 'scripts/verification/itrade/enterprise-fixtures-live.mjs']],
  ['IT-005-C', 'run-HgRVoz', '9401a22976c5c3cd4b636078df114d0206690892', ['apps/api/src/plugins/ai-itrade/enterprise-context', 'apps/api/src/plugins/ai-itrade/enterprise-service.ts', 'apps/api/src/plugins/ai-itrade/ai-itrade.controller.ts', 'apps/api/src/plugins/ai-itrade/ai-itrade.guards.ts', 'apps/api/src/plugins/ai-itrade/ai-itrade-runtime.module.ts', 'scripts/verification/itrade/enterprise-http.mjs']],
  ['IT-005-D', 'run-rXQjca', '1d3297c81b681a613c0181fdda07f068a5f78f4c', ['apps/web/app/ai-itrade/_components/enterprise-workspace', 'apps/web/app/ai-itrade/_host/client-host.tsx', 'apps/web/app/ai-itrade/_host/adapters.ts', 'scripts/verification/itrade/host-adapters.test.mjs']]
];
const git = args => execFileSync('git', args, { cwd: root, stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8' }).trim();
const reused = [];
for (const [taskId, run, commit, paths] of gates) {
  const report = JSON.parse(readFileSync(resolve(root, '.artifacts/verification', taskId, run, 'report.json'), 'utf8'));
  assert.equal(report.status, 'PASS'); assert.equal(report.exitCode, 0); assert.equal(report.taskId, taskId);
  git(['merge-base', '--is-ancestor', commit, 'HEAD']); git(['diff', '--quiet', commit, '--', ...paths]);
  reused.push({ taskId, run, commit, inputsUnchanged: true });
}
const base = readSyntheticCredentials(), { values } = loadTestState();
const identity = await withTestDatabase(async (db, identity) => {
  const enterprises = (await db.query('SELECT e.id,e.workspace_id FROM ai_itrade_enterprise e JOIN client_workspace w ON w.id=e.workspace_id WHERE e.project_id=$1 AND e.status=$2 AND w.status=$2 ORDER BY e.code', [base.projectId, 'active'])).rows;
  assert.equal(enterprises.length, 2); assert.deepEqual(enterprises.map(x => x.workspace_id).sort(), [...base.workspaceIds].sort());
  const homes = (await db.query('SELECT h.member_id,h.home_enterprise_id FROM ai_itrade_member_home h JOIN ai_itrade_enterprise e ON e.project_id=h.project_id AND e.id=h.home_enterprise_id WHERE h.project_id=$1', [base.projectId])).rows;
  assert.equal(homes.length, 6); assert.equal(new Set(homes.map(x => x.member_id)).size, 6);
  assert.ok(!homes.some(x => x.member_id === base.clients[3].id));
  const records = (await db.query('SELECT r.enterprise_id,r.source_key,r.source_ref,r.synthetic FROM ai_itrade_scoped_record r JOIN member_user m ON m.id=r.owner_member_id WHERE r.project_id=$1', [base.projectId])).rows;
  assert.equal(records.length, 6);
  for (const company of enterprises) assert.equal(records.filter(x => x.enterprise_id === company.id).length, 3);
  for (const record of records) { assert.equal(record.synthetic, true); assert.match(record.source_key, /^b3-c1:v1:/); assert.match(record.source_ref, /^urn:ai-itrade:synthetic:b3-c1:v1:/); }
  assert.equal((await db.query('SELECT COUNT(*)::int AS count FROM ai_itrade_record_assignment WHERE project_id=$1', [base.projectId])).rows[0].count, 2);
  return identity;
});
for (const path of ['/health', '/ready']) {
  const response = await fetch(values.NEXT_PUBLIC_API_URL + path, { signal: AbortSignal.timeout(5000) }); assert.equal(response.status, 200);
}
const anonymous = await fetch(values.NEXT_PUBLIC_API_URL + '/client/plugins/ai-itrade/enterprises', { signal: AbortSignal.timeout(5000) }); assert.equal(anonymous.status, 401);
const directory = resolve(root, '.artifacts/itrade-test');
const browser = JSON.parse(readFileSync(resolve(directory, 'B3-enterprise-browser.json'), 'utf8'));
assert.equal(browser.status, 'FUNCTIONAL_PASS'); assert.ok(browser.checks.every(x => x.pass === true));
git(['diff', '--quiet', browser.sourceSha, '--', 'apps/web/app/ai-itrade/_components/enterprise-workspace', 'apps/web/app/ai-itrade/_host']);
const screenshots = browser.screenshots.map(file => ({ file, sourceSha: browser.sourceSha, sha256: createHash('sha256').update(readFileSync(resolve(directory, 'screenshots', file))).digest('hex') }));
const result = { status: 'PASS', scope: '865-111 AT-01 enterprise mapping/read workspace/ownership; not IT-006/IT-007 or owner acceptance', at: new Date().toISOString(), sourceSha: git(['rev-parse', 'HEAD']), identity, reused, screenshots, manualPending: browser.manualPending };
writeFileSync(resolve(directory, 'B3-enterprise-closeout.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ status: result.status, reusedGates: reused.length, enterprises: 2, homes: 6, syntheticRecords: 6, explicitAssignments: 2, manualPending: browser.manualPending.length }));
