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
export function readDatabaseEnvironment(mode, input = process.env) {
  const p = profile(mode);
  assertLocalPath(p.environmentFile);
  const local = existsSync(p.environmentFile) ? parseEnv(readFileSync(p.environmentFile, "utf8")) : {};
  // Explicit process/root values, including empty strings, win. No credential fallback between modes.
  return { ...local, ...environment.readRepositoryEnvironment(input) };
}
export async function withDatabase(mode, input, operation) {
  const target = environment.resolveDatabaseEnvironment(mode, input);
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
export async function checkDatabase(mode, input = readDatabaseEnvironment(mode)) {
  return withDatabase(mode, input, async (_client, target, identity) => ({
    status: "CONNECTED", connectionAttempted: true, target, identity
  }));
}
