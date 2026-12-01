import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runContract } from './contract.mjs';

const args = process.argv.slice(2);
assert.ok(args.length === 0 || ([2, 4].includes(args.length) && args[0] === '--source-root' && (args.length === 2 || args[2] === '--audit-root')), 'B21_VERIFY_USAGE');
const sourceRoot = resolve(args[1] ?? process.cwd());
const auditRoot = resolve(args[3] ?? sourceRoot);
console.log(JSON.stringify(await runContract({ sourceRoot, auditRoot })));
// Reuse A/B's actual producer-driven selected-version, error-clearing and lifecycle tests.
// Do not fork a second set of successful fixtures into D's tooling.
const tests = [
  fileURLToPath(new URL('./safety.test.mjs', import.meta.url)),
  resolve(sourceRoot, 'apps/web/app/ai-itrade/_components/indexed-knowledge-questions/indexed-knowledge-questions.test.mjs'),
  resolve(sourceRoot, 'apps/web/app/ai-itrade/_components/marketing-plan-generation/contract.test.mjs'),
];
const auditTest = resolve(auditRoot, 'apps/web/app/ai-itrade/_components/enterprise-audit-export/contract.test.mjs');
if (existsSync(auditTest)) tests.push(auditTest);
assert.ok(tests.every(existsSync), 'B21_ACTUAL_PRODUCER_CONSUMER_TESTS_REQUIRED');
const result = spawnSync(process.execPath, ['--test', ...tests], { cwd: sourceRoot, stdio: 'inherit', timeout: 90000,
  env: { ...process.env, API_PRODUCER_ROOT: auditRoot } });
if (result.error || result.status !== 0) process.exitCode = 1;
