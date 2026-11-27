import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assertPrivatePath, directory, paths, privateJson, profile, root } from '../test-config.mjs';
import { withTestDatabase } from '../test-database.mjs';
import { additionalAccountIdentities, buildFixture, provenance, stableId } from './fixtures.mjs';
import { applyPlan, planOwnership, planSeed } from './plan.mjs';
import { createRepository } from './repository.mjs';

export const enterpriseAccountsPath = resolve(directory, 'enterprise-accounts.json');
const kinds = ['admin', 'operator', 'user'];

// Called only inside withTestDatabase + the repository's transaction/seed lock.
function extraAccounts(owner, base, mode) {
  assertPrivatePath(enterpriseAccountsPath);
  execFileSync('git', ['check-ignore', '--quiet', enterpriseAccountsPath], { cwd: root, stdio: 'ignore' });
  if (!existsSync(enterpriseAccountsPath)) {
    if (mode === 'preview') return { clients: additionalAccountIdentities(owner.instanceId) };
    assert.equal(mode, 'create', 'Run protected seed to create independent B credentials first');
    const clients = additionalAccountIdentities(owner.instanceId).map(account => ({ ...account, password: 'Q9-' + randomBytes(32).toString('hex') }));
    privateJson(enterpriseAccountsPath, { version: 1, repository: root, database: profile.database, instanceId: owner.instanceId,
      projectId: base.projectId, workspaceIds: base.workspaceIds, provenance, clients }, true);
  }
  const stat = lstatSync(enterpriseAccountsPath);
  assert.ok(stat.isFile() && !stat.isSymbolicLink() && (stat.mode & 0o077) === 0, 'B credential file must be a private regular file');
  const saved = JSON.parse(readFileSync(enterpriseAccountsPath, 'utf8'));
  assert.equal(saved.version, 1); assert.equal(saved.repository, root); assert.equal(saved.database, profile.database);
  assert.equal(saved.instanceId, owner.instanceId); assert.equal(saved.projectId, base.projectId); assert.deepEqual(saved.workspaceIds, base.workspaceIds);
  assert.deepEqual(saved.provenance, provenance); assert.equal(saved.clients.length, 3);
  for (const [i, account] of saved.clients.entries()) {
    const kind = kinds[i];
    assert.equal(account.kind, kind); assert.equal(account.id, stableId(owner.instanceId, 'account-b-' + kind));
    assert.equal(account.username, 'itrade-enterprise-b-' + kind); assert.equal(account.email, account.username + '@example.test');
    assert.equal(account.nickname, '纯合成企业B ' + kind);
    assert.ok(typeof account.password === 'string' && account.password.length >= 32, 'Invalid B credential');
  }
  return saved;
}

/** Protected coordinator entry. Importing this module performs no DB/file operations.
 * `seed` prepares all fixtures; `plan` is read-only; `apply` applies explicit record ownership.
 * Optional request is an OwnershipRequest with every record's enterprise/owner/assignees explicit.
 */
export async function main(action = 'plan', request) {
  assert.ok(['seed', 'plan', 'apply'].includes(action), 'Unknown fixture action');
  assert.ok(action !== 'seed' || request === undefined, 'Seed does not accept external mappings');
  assert.ok(request === undefined || (request && typeof request === 'object' && Array.isArray(request.mappings)), 'Invalid explicit ownership request');
  return withTestDatabase(async (client, identity, _values, owner) => {
    let fixture, extra, base;
    const repository = createRepository(client, async () => {
      // Refuse missing base credentials rather than allowing the imported base helper to create them.
      assertPrivatePath(paths.credentials); assert.ok(existsSync(paths.credentials), 'Existing base seed is required');
      const { readSyntheticCredentials } = await import('../test-seed.mjs');
      base = readSyntheticCredentials();
      assert.equal(base.instanceId, owner.instanceId);
      extra = extraAccounts(owner, base, action === 'apply' ? 'existing' : 'preview'); fixture = buildFixture(base, extra);
      return fixture;
    }, { ownershipRequest: request, hashMember: async memberId => {
      const matches = extra.clients.filter(x => x.id === memberId); assert.equal(matches.length, 1, 'Unknown new B member');
      const require = createRequire(resolve(root, 'apps/api/package.json'));
      return require('bcryptjs').hash(matches[0].password, 12);
    } });
    const build = snapshot => {
      if (request === undefined && action !== 'apply') {
        const plan = planSeed(fixture, snapshot);
        // Validate the entire plan before persisting any new password file.
        if (action === 'seed') extra = extraAccounts(owner, base, 'create');
        return plan;
      }
      const ownership = planOwnership(request ?? fixture.ownership, snapshot);
      return { inserts: [...ownership.records.map(row => ({ table: 'records', row })), ...ownership.assignments.map(row => ({ table: 'assignments', row }))], transitions: [], unchanged: ownership.unchanged };
    };
    if (action === 'plan') return repository.transaction(async tx => {
      const plan = build(await tx.snapshot());
      return { status: 'ENTERPRISE_FIXTURE_PLAN', identity, provenance, plan };
    });
    const result = await applyPlan(repository, build);
    return { status: 'ENTERPRISE_FIXTURES_APPLIED', identity, provenance, ...result,
      passwordsReset: false, existingGrantsChanged: false, baseCredentialsChanged: false };
  });
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const [action, mappingPath, ...extra] = process.argv.slice(2);
    assert.equal(extra.length, 0); assert.ok(['seed', 'plan', 'apply'].includes(action));
    // Request file is read only after the database target/identity has been checked.
    if (mappingPath) {
      assert.ok(action !== 'seed');
      const request = await withTestDatabase(async () => JSON.parse(readFileSync(resolve(mappingPath), 'utf8')));
      console.log(JSON.stringify(await main(action, request)));
    } else console.log(JSON.stringify(await main(action)));
  } catch {
    // A pg/file/JSON error may contain SQL values or secrets: never echo raw errors.
    console.error(JSON.stringify({ status: 'REJECTED', reason: 'Enterprise fixture validation or database operation failed; coordinator must inspect privately.' }));
    process.exitCode = 1;
  }
}
