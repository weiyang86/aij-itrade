import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { assertPortAvailable } from '../port-availability.mjs';
import { schemaInvocation, apiRoot } from '../prisma-schema.mjs';
import { assertLocalMigrationLedger } from '../database/migration.mjs';
import { localMigrations } from '../base-development/database.mjs';
import { root, profile, paths, docker, localContext, loadTestState, initializeTestFiles, privateJson } from './test-config.mjs';

const labelsFor = owner => ({ 'io.aij.repository': root, 'io.aij.project': 'ai-itrade', 'io.aij.environment': 'test', 'io.aij.instance': owner.instanceId });
function labelsMatch(labels, owner) { for (const [key, value] of Object.entries(labelsFor(owner))) assert.equal(labels?.[key], value, 'Docker ownership mismatch'); }
export function inspectTestResources(owner) {
  localContext(owner);
  const names = docker(['ps', '-a', '--format', '{{.Names}}']).split('\n');
  const volumes = docker(['volume', 'ls', '--format', '{{.Name}}']).split('\n');
  if (volumes.includes(profile.volume)) {
    const [volume] = JSON.parse(docker(['volume', 'inspect', profile.volume]));
    labelsMatch(volume.Labels, owner); assert.equal(volume.Driver, 'local'); assert.deepEqual(volume.Options ?? {}, {});
  } else assert.ok(!owner.initialized, 'Owned data volume is missing; refusing empty replacement');
  if (!names.includes(profile.container)) return null;
  const format = '{"Id":{{json .Id}},"Image":{{json .Image}},"Name":{{json .Name}},"Labels":{{json .Config.Labels}},"Ports":{{json .HostConfig.PortBindings}},"Mounts":{{json .Mounts}},"Running":{{json .State.Running}}}';
  const container = JSON.parse(docker(['inspect', '--format', format, profile.container]));
  labelsMatch(container.Labels, owner); assert.equal(container.Image, owner.imageId); assert.equal(container.Name, '/' + profile.container);
  assert.deepEqual(container.Ports, { '5432/tcp': [{ HostIp: '127.0.0.1', HostPort: String(profile.port) }] });
  assert.equal(container.Mounts.length, 1); assert.equal(container.Mounts[0].Type, 'volume');
  assert.equal(container.Mounts[0].Name, profile.volume); assert.equal(container.Mounts[0].Destination, '/var/lib/postgresql/data');
  return container;
}
export async function withTestDatabase(operation) {
  const { owner, values } = loadTestState(); const container = inspectTestResources(owner);
  assert.ok(container?.Running, 'Owned test PostgreSQL is not running');
  const client = new pg.Client({ connectionString: values.TEST_DATABASE_URL, ssl: false, connectionTimeoutMillis: 3000, query_timeout: 10000, application_name: 'ai-itrade-test-coordinator' });
  client.on('error', () => {});
  try {
    await client.connect();
    const { rows: [identity] } = await client.query('SELECT current_database() AS database,current_user AS "user",session_user AS "sessionUser",inet_server_port() AS "serverPort",current_setting(\'server_version_num\') AS version');
    assert.equal(identity.database, profile.database); assert.equal(identity.user, profile.user); assert.equal(identity.sessionUser, profile.user);
    assert.equal(identity.serverPort, 5432); assert.match(identity.version, /^16\d{4}$/);
    return await operation(client, identity, values, owner);
  } finally { await client.end().catch(() => {}); }
}
export async function startTestDatabase() {
  const state = initializeTestFiles(), { owner } = state; let container = inspectTestResources(owner);
  if (!container?.Running) await assertPortAvailable(profile.port);
  const labelArgs = Object.entries(labelsFor(owner)).flatMap(([k, v]) => ['--label', k + '=' + v]);
  if (!container) {
    if (!docker(['volume', 'ls', '--format', '{{.Name}}']).split('\n').includes(profile.volume)) docker(['volume', 'create', ...labelArgs, profile.volume]);
    docker(['run', '--detach', '--name', profile.container, ...labelArgs, '--publish', `127.0.0.1:${profile.port}:5432`, '--env-file', paths.dockerEnv,
      '--mount', `type=volume,source=${profile.volume},target=/var/lib/postgresql/data`, '--pull', 'never', profile.image]);
  } else if (!container.Running) docker(['start', container.Id]);
  container = inspectTestResources(owner); assert.ok(container?.Running);
  let identity;
  for (let n = 0; n < 30; n++) {
    try { identity = await withTestDatabase(async (_client, value) => value); break; }
    catch (error) { if (n === 29) throw error; await new Promise(done => setTimeout(done, 500)); }
  }
  owner.initialized = true; privateJson(paths.owner, owner);
  return { status: 'RUNNING_AND_IDENTITY_CHECKED', host: '127.0.0.1', port: profile.port, identity, containerId: container.Id };
}
export async function migrateTestDatabase(action = 'deploy') {
  assert.ok(['deploy', 'status'].includes(action), 'Only deploy/status are permitted');
  return withTestDatabase(async (client, identity, values) => {
    const migrations = localMigrations();
    const { rows: [lock] } = await client.query("SELECT pg_try_advisory_lock(hashtext('ai-itrade-test-migrate'),hashtext(current_database())) AS locked");
    assert.equal(lock.locked, true, 'Another migration is active');
    try {
      const { rows: tables } = await client.query("SELECT tablename FROM pg_tables WHERE schemaname='public'");
      if (tables.some(t => t.tablename === '_prisma_migrations')) {
        const { rows } = await client.query('SELECT migration_name,checksum,finished_at,rolled_back_at FROM public._prisma_migrations');
        assertLocalMigrationLedger(migrations, rows);
      } else {
        const { rows: enums } = await client.query("SELECT typname FROM pg_type t JOIN pg_namespace n ON n.oid=t.typnamespace WHERE n.nspname='public' AND typtype='e'");
        assert.equal(tables.length, 0, 'Initial migration requires empty public schema'); assert.equal(enums.length, 0);
      }
      const invocation = schemaInvocation(['validate']);
      invocation.args = [invocation.args[0], 'migrate', action, '--config', resolve(apiRoot, 'prisma.config.mjs')];
      // Prisma CLI's schema variable is DATABASE_URL; only the checked TEST_DATABASE_URL is mapped into this child.
      invocation.options.env.DATABASE_URL = values.TEST_DATABASE_URL; invocation.options.timeout = 180000;
      const child = spawnSync(invocation.command, invocation.args, invocation.options);
      let output = (child.stdout ?? '') + (child.stderr ?? '');
      for (const secret of [values.TEST_DATABASE_URL, new URL(values.TEST_DATABASE_URL).password]) output = output.split(secret).join('[REDACTED]');
      mkdirSync(resolve(root, '.artifacts/itrade-test'), { recursive: true });
      privateJson(resolve(root, '.local-data/ai-itrade/test/last-migration.json'), { action, identity, exitCode: child.status, output });
      assert.equal(child.status, 0, 'Migration failed; inspect ignored sanitized last-migration.json');
      const { rows } = await client.query('SELECT migration_name,checksum,finished_at,rolled_back_at FROM public._prisma_migrations');
      assertLocalMigrationLedger(migrations, rows); assert.equal(rows.length, migrations.length);
      return { status: 'MIGRATIONS_VERIFIED', identity, migrations: rows.length, action };
    } finally { await client.query("SELECT pg_advisory_unlock(hashtext('ai-itrade-test-migrate'),hashtext(current_database()))"); }
  });
}
if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  try {
    const [action, ...extra] = process.argv.slice(2); assert.equal(extra.length, 0);
    const result = action === 'up' ? await startTestDatabase() : action === 'check' ? await withTestDatabase(async (_c, identity) => ({ status: 'IDENTITY_VERIFIED', port: profile.port, identity }))
      : action === 'migrate' ? await migrateTestDatabase('deploy') : action === 'status' ? await migrateTestDatabase('status') : null;
    assert.ok(result, 'Usage: test-database.mjs up|check|migrate|status'); console.log(JSON.stringify(result));
  } catch (error) { console.error(JSON.stringify({ status: 'REJECTED', reason: error.code ?? error.message?.split('\n')[0] ?? 'test database operation failed' })); process.exitCode = 1; }
}
