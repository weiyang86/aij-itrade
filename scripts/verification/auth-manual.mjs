import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { acceptanceRecord, assertLocalPath, profile, repositoryRoot } from "../database/connection.mjs";
import { createAcceptance, migrate } from "../database/migration.mjs";
import { seedDatabase } from "../database/seed.mjs";
import { assertPortAvailable } from "../port-availability.mjs";
import { authEnvironment, authKeys } from "./auth-support.mjs";
import { inspectApi } from "./readiness-manual.mjs";
import { applicationSessions, waitReady } from "./readiness-support.mjs";

const directory = join(repositoryRoot, ".artifacts/af-013"), statePath = join(directory, "manual.json");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const save = state => { assertLocalPath(statePath); writeFileSync(statePath, JSON.stringify(state, null, 2) + "\n", { mode: 0o600 }); };
function assertOwned(state, actual) {
  assert.equal(state.task, "AF-013"); assert.equal(acceptanceRecord("test", state.acceptanceId).task, "AF-013");
  assert.equal(actual.pid, state.pid); assert.equal(actual.command, state.process.command); assert.equal(actual.birth, state.process.birth);
  assert.equal(actual.cwd, resolve(repositoryRoot, "apps/api"));
  assert.equal(actual.command, process.execPath + " " + resolve(repositoryRoot, "apps/api/dist/main.js"));
}
async function locked(operation) {
  assertLocalPath(directory); mkdirSync(directory, { recursive: true, mode: 0o700 }); const path = join(directory, "manual.lock");
  writeFileSync(path, JSON.stringify({ pid: process.pid, ppid: process.ppid, cwd: process.cwd() }), { flag: "wx", mode: 0o600 });
  try { return await operation(); } finally { unlinkSync(path); }
}
async function stop(state) {
  const actual = inspectApi(state.pid);
  if (actual) {
    assertOwned(state, actual);
    writeFileSync(join(directory, "stop-" + state.runId + ".json"), JSON.stringify({ assertion: "PID/PPID/CWD/command/birth checked before exact owned PID signal", actual }, null, 2) + "\n");
    process.kill(state.pid, "SIGTERM");
  }
  for (let i = 0; i < 50; i++) {
    if (!inspectApi(state.pid) && (await applicationSessions(state.acceptanceId, "AF-013")).length === 0) {
      state.status = "STOPPED"; state.sessions = []; save(state); return state;
    }
    await sleep(100);
  }
  throw new Error("Owned API or pool did not close; no force kill");
}
export async function prepareAuthManual() {
  return locked(async () => {
    const previous = existsSync(statePath) ? JSON.parse(readFileSync(statePath, "utf8")) : undefined;
    if (previous?.status === "PREPARED") {
      const actual = inspectApi(previous.pid);
      if (actual) { assertOwned(previous, actual); await waitReady(); return previous; }
    }
    await assertPortAvailable(3656);
    let lease, seeded;
    if (previous) {
      assert.equal(previous.task, "AF-013"); lease = acceptanceRecord("test", previous.acceptanceId);
      await migrate({ mode: "test", action: "status", acceptanceId: lease.id });
      // Existing accounts and initial files are never reset, even after a manual password change.
      assertLocalPath(previous.initialPasswordFile); assert.ok(existsSync(previous.initialPasswordFile));
    } else {
      lease = await createAcceptance("test", "AF-013"); await migrate({ mode: "test", action: "deploy", acceptanceId: lease.id });
      seeded = await seedDatabase({ mode: "test", acceptanceId: lease.id, generateCredentials: true });
    }
    const keys = authKeys(lease.id), runId = randomUUID(), logFile = join(directory, "manual-" + runId + ".log"); assertLocalPath(logFile);
    const fd = openSync(logFile, "wx", 0o600);
    const child = spawn(process.execPath, [resolve(repositoryRoot, "apps/api/dist/main.js")], { cwd: resolve(repositoryRoot, "apps/api"), detached: true,
      env: Object.fromEntries(Object.entries(authEnvironment(lease.id, keys.secret)).filter(([, v]) => v !== undefined)), stdio: ["ignore", fd, fd] });
    closeSync(fd); assert.ok(child.pid); child.unref();
    let actual;
    for (let i = 0; i < 20; i++) { await sleep(100); actual = inspectApi(child.pid); if (actual?.cwd && actual?.birth) break; }
    assert.ok(actual); const p = profile("test");
    const state = { task: "AF-013", status: "STARTING", runId, pid: child.pid, process: actual, acceptanceId: lease.id, database: lease.database,
      username: "aij-admin", initialPasswordFile: seeded?.credentials.file ?? previous.initialPasswordFile, jwtKeyFile: keys.path,
      databaseRole: p.user, databasePasswordFile: p.secretFile, logFile,
      healthUrl: "http://localhost:3656/api/health", readyUrl: "http://localhost:3656/api/ready",
      loginUrl: "http://localhost:3656/api/auth/login", meUrl: "http://localhost:3656/api/auth/me",
      stopCommand: "node scripts/verification/auth-manual.mjs stop", cleanup: "Stop only recorded owned API; retain synthetic databases/volumes/credentials. No reset/drop/down -v.",
      scope: "Synthetic administrator, test environment only; no Web login, RBAC authorization, refresh or logout/revocation" };
    assertOwned(state, actual); save(state);
    try { await waitReady(); state.status = "PREPARED"; state.sessions = await applicationSessions(lease.id, "AF-013"); save(state); return state; }
    catch (error) { await stop(state); throw error; }
  });
}
export async function stopAuthManual() {
  return locked(async () => { const state = JSON.parse(readFileSync(statePath, "utf8")); assert.equal(state.task, "AF-013"); return stop(state); });
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const args = process.argv.slice(2); assert.equal(args.length, 1); assert.ok(["prepare", "stop"].includes(args[0]));
    console.log(JSON.stringify(await (args[0] === "prepare" ? prepareAuthManual() : stopAuthManual())));
  } catch { console.error(JSON.stringify({ status: "REJECTED", reason: "Owned auth preparation/stop failed; inspect local state and process ownership; no credential reset or force kill" })); process.exitCode = 2; }
}
