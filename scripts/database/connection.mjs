import pg from "pg";
import { existsSync, lstatSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseEnv } from "node:util";
import environment from "../runtime-environment.cjs";

export const { repositoryRoot } = environment;
export class DatabaseOperationError extends Error {
  constructor(message, exitCode = 3, details = {}) {
    super(message);
    this.exitCode = exitCode;
    this.details = details;
  }
}
export function profile(mode) {
  if (!["dev", "test"].includes(mode)) throw new environment.DatabaseTargetError("Database mode must explicitly be dev or test");
  const directory = join(repositoryRoot, ".local-data/postgres", mode);
  return Object.freeze({
    mode, project: "aij-foundation-" + mode, port: mode === "dev" ? 55432 : 55433,
    database: "aij_foundation_" + mode, user: "aij_foundation_" + mode,
    directory, environmentFile: join(directory, ".env"), secretFile: join(directory, "postgres-password"),
    stateFile: join(directory, "owner.json"), composeFile: join(repositoryRoot, "ops/compose." + mode + ".yml"),
    volume: "aij-foundation-" + mode + "_postgres_data"
  });
}
export function assertLocalPath(path) {
  if (!path.startsWith(repositoryRoot + "/")) throw new DatabaseOperationError("Database files must stay in this repository", 2);
  let cursor = repositoryRoot;
  for (const component of path.slice(repositoryRoot.length + 1).split("/")) {
    if (["", ".", ".."].includes(component)) throw new DatabaseOperationError("Invalid local database file path", 2);
    cursor = join(cursor, component);
    if (lstatSync(cursor, { throwIfNoEntry: false })?.isSymbolicLink()) throw new DatabaseOperationError("Database files cannot traverse symlinks", 2);
  }
}
export function acceptanceRecord(mode, id) {
  const p = profile(mode);
  if (typeof id !== "string" || !/^[a-f0-9]{16}$/.test(id)) throw new DatabaseOperationError("Invalid acceptance ID", 2);
  const path = join(repositoryRoot, ".local-data/postgres/acceptance", id + ".json");
  assertLocalPath(path); assertLocalPath(p.stateFile);
  let record, owner;
  try { record = JSON.parse(readFileSync(path, "utf8")); owner = JSON.parse(readFileSync(p.stateFile, "utf8")); }
  catch { throw new DatabaseOperationError("Acceptance ownership record is missing or unreadable", 2); }
  if (record.task !== "AF-010" || record.id !== id || record.mode !== mode || record.ready !== true ||
      record.repository !== repositoryRoot || record.database !== "aij_foundation_af010_" + mode + "_" + id ||
      owner.repository !== repositoryRoot || owner.mode !== mode || owner.project !== p.project ||
      !/^[a-f0-9-]{36}$/.test(owner.instanceId) || record.instanceId !== owner.instanceId) {
    throw new DatabaseOperationError("Acceptance database does not belong to this repository/mode/instance", 2);
  }
  return Object.freeze(record);
}
export function resolveDatabaseTarget(mode, input, acceptanceId) {
  if (acceptanceId === undefined) return environment.resolveDatabaseEnvironment(mode, input);
  const record = acceptanceRecord(mode, acceptanceId);
  const variable = mode === "test" ? "TEST_DATABASE_URL" : "DATABASE_URL";
  let url;
  try {
    const raw = input[variable];
    if (typeof raw !== "string" || /[\s#]/.test(raw) || raw.endsWith("?")) throw new Error();
    url = new URL(raw);
    if (url.pathname !== "/" + record.database) throw new Error();
  } catch { throw new DatabaseOperationError("Acceptance URL must select its exact owned database", 2); }
  // Reuse the original host/user/port/secret policy; only a recorded database name may differ.
  url.pathname = "/" + profile(mode).database;
  const target = environment.resolveDatabaseEnvironment(mode, { ...input, [variable]: url.href });
  return Object.freeze({ ...target, database: record.database, acceptanceId });
}
export function readDatabaseEnvironment(mode, input = process.env, acceptanceId) {
  const p = profile(mode);
  assertLocalPath(p.environmentFile);
  const local = existsSync(p.environmentFile) ? parseEnv(readFileSync(p.environmentFile, "utf8")) : {};
  // Explicit process/root values, including empty strings, win. No credential fallback between modes.
  const values = { ...local, ...environment.readRepositoryEnvironment(input) };
  if (acceptanceId !== undefined) {
    const base = environment.resolveDatabaseEnvironment(mode, values);
    const record = acceptanceRecord(mode, acceptanceId);
    const url = new URL(values[base.variable]); url.pathname = "/" + record.database;
    values[base.variable] = url.href;
  }
  return values;
}
export async function withDatabase(mode, input, operation, { acceptanceId } = {}) {
  const target = resolveDatabaseTarget(mode, input, acceptanceId);
  const password = decodeURIComponent(new URL(input[target.variable]).password);
  const client = new pg.Client({
    host: target.host, port: target.port, database: target.database, user: target.user, password,
    ssl: false, connectionTimeoutMillis: 3000, query_timeout: 5000, statement_timeout: 5000,
    application_name: "aij-af-005-" + mode, options: "-c search_path=pg_catalog"
  });
  client.on("error", () => {}); // Never allow raw driver errors/URLs to escape through an unhandled event.
  try {
    await client.connect();
    const { rows: [identity] } = await client.query(
      "SELECT current_database() AS database, current_user AS \"user\", session_user AS \"sessionUser\", " +
      "inet_server_port() AS \"serverPort\", current_setting('server_version') AS version, " +
      "pg_postmaster_start_time()::text AS \"startedAt\""
    );
    if (identity.database !== target.database || identity.user !== target.user ||
        identity.sessionUser !== target.user || identity.serverPort !== 5432) {
      throw new DatabaseOperationError("Connected database identity does not match the validated target", 3, { target, connectionAttempted: true });
    }
    return await operation(client, target, identity);
  } catch (error) {
    if (error instanceof DatabaseOperationError) throw error;
    const code = typeof error.code === "string" && /^[A-Z0-9]{3,30}$/.test(error.code) ? error.code : "UNAVAILABLE";
    throw new DatabaseOperationError("Database connection/query failed: " + code, 3, { target, connectionAttempted: true });
  } finally { await client.end().catch(() => {}); }
}
export async function checkDatabase(mode, input = readDatabaseEnvironment(mode), options = {}) {
  return withDatabase(mode, input, async (_client, target, identity) => ({
    status: "CONNECTED", connectionAttempted: true, target, identity
  }), options);
}
