import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const json = name => JSON.parse(readFileSync('.artifacts/itrade-test/' + name, 'utf8'));
for (const name of ['B17-E-migration-first.json', 'B17-E-migration-repeat.json']) {
  const value = json(name); assert.equal(value.status, 'MIGRATIONS_VERIFIED'); assert.equal(value.migrations, 64);
  assert.equal(value.identity.database, 'ai_itrade_test'); assert.equal(value.identity.user, 'ai_itrade_test');
}
const sql = readFileSync('apps/api/prisma/migrations/20261201072500_ai_itrade_trade_pdf_project_scope/migration.sql', 'utf8');
assert.equal(sql, readFileSync('apps/api/src/plugins/ai-itrade/trade-pdf-import/project-scope-fix.sql', 'utf8'));
assert.ok(sql.includes("p.code=(f.project_id || '-' || p.environment)"));
const refusal = json('B17-project-scope-check.json'); assert.equal(refusal.status, 'PASS'); assert.equal(refusal.persistedMutations, 0); assert.equal(refusal.checks.length, 24);
assert.ok(refusal.checks.every(x => x.status === 'PASS'));
const live = json('B17-pdf-http.json'); assert.equal(live.status, 'PASS'); assert.equal(live.imports.length, 3);
assert.ok(live.checks.some(x => x.name.includes('same-transaction-audit-rollback') && x.status === 'PASS'));
assert.ok(live.requests.every(x => x.pass));
console.log(JSON.stringify({ status: 'PASS', checks: 24, realPdfImports: 3, deploymentAndReplay: true }));
