import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, readFile, rename, unlink } from 'node:fs/promises';
import { hostname } from 'node:os';
import { dirname, parse, resolve } from 'node:path';

export async function safePath(path) {
  path = resolve(path);
  let cursor = parse(path).root;
  for (const part of path.slice(cursor.length).split('/').filter(Boolean)) {
    cursor = resolve(cursor, part);
    try { assert.ok(!(await lstat(cursor)).isSymbolicLink(), 'MIGRATION_SYMLINK_REFUSED'); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  return path;
}
export async function privateRead(path, max = 128 * 1024 * 1024) {
  path = await safePath(path);
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const stat = await handle.stat();
    assert.ok(stat.isFile() && (stat.mode & 0o077) === 0 && stat.size <= max, 'MIGRATION_PRIVATE_FILE_REQUIRED');
    return await handle.readFile();
  } finally { await handle.close(); }
}
export async function privateWrite(path, bytes, { replace = false } = {}) {
  path = await safePath(path);
  await mkdir(dirname(path), { recursive: true, mode: 0o700 });
  if (replace) {
    try { await privateRead(path); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  const temporary = replace ? path + '.' + randomUUID() + '.tmp' : path;
  const handle = await open(temporary, constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW, 0o600);
  try { await handle.writeFile(bytes); await handle.sync(); }
  finally { await handle.close(); }
  if (replace) await rename(temporary, path);
  const directory = await open(dirname(path), constants.O_RDONLY);
  try { await directory.sync(); } finally { await directory.close(); }
  return path;
}
export const privateJsonRead = async path => JSON.parse((await privateRead(path)).toString('utf8'));
export const privateJsonWrite = (path, value, options) => privateWrite(path, JSON.stringify(value, null, 2) + '\n', options);

/** Lock loss never authorizes a write. A provably dead local process may be reclaimed. */
export async function lockedJournal(path, operation) {
  path = await safePath(path);
  const lockPath = path + '.lock', nonce = randomUUID();
  const token = { pid: process.pid, hostname: hostname(), nonce };
  try { await privateJsonWrite(lockPath, token); }
  catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const existing = await privateJsonRead(lockPath);
    assert.equal(existing.hostname, hostname(), 'MIGRATION_JOURNAL_LOCKED');
    assert.ok(Number.isSafeInteger(existing.pid) && existing.pid > 0 && typeof existing.nonce === 'string', 'MIGRATION_JOURNAL_LOCKED');
    let dead = false;
    try { process.kill(existing.pid, 0); } catch (probe) { dead = probe.code === 'ESRCH'; }
    assert.ok(dead, 'MIGRATION_JOURNAL_LOCKED');
    assert.deepEqual(await privateJsonRead(lockPath), existing, 'MIGRATION_LOCK_CHANGED');
    await unlink(lockPath);
    await privateJsonWrite(lockPath, token);
  }
  async function owned() { assert.deepEqual(await privateJsonRead(lockPath), token, 'MIGRATION_LOCK_CHANGED'); }
  const journal = {
    async read() { await owned(); try { return await privateJsonRead(path); } catch (error) { if (error.code === 'ENOENT') return null; throw error; } },
    async write(state) { await owned(); await privateJsonWrite(path, state, { replace: true }); },
  };
  try { return await operation(journal); }
  finally { await owned(); await unlink(lockPath); }
}

export async function publicJsonRead(path, max = 1024 * 1024) {
  const stat = await lstat(await safePath(path));
  assert.ok(stat.isFile() && stat.size <= max, 'MIGRATION_PUBLIC_FILE_LIMIT');
  return JSON.parse(await readFile(path, 'utf8'));
}
