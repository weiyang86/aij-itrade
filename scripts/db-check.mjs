import environment from "./runtime-environment.cjs";
import { checkDatabase, readDatabaseEnvironment, DatabaseOperationError } from "./database/connection.mjs";

// Explicit --config-only preserves the connection-free AF-004 policy check.
try {
  const args = process.argv.slice(2);
  const configOnly = args.includes("--config-only");
  const modes = args.filter((arg) => !["--", "--config-only"].includes(arg));
  if (args.filter((arg) => arg === "--").length > 1 || args.filter((arg) => arg === "--config-only").length > 1 || modes.length !== 1) {
    throw new environment.DatabaseTargetError("Usage: pnpm run db:check -- dev|test [--config-only] (one optional --)");
  }
  const mode = modes[0];
  const values = readDatabaseEnvironment(mode);
  const target = environment.resolveDatabaseEnvironment(
    mode, values
  );
  console.log(JSON.stringify(configOnly ? { status: "CONFIG_VALID", connectionAttempted: false, target } : await checkDatabase(mode, values)));
} catch (error) {
  console.error(JSON.stringify({
    status: "REJECTED", connectionAttempted: false,
    reason: error instanceof environment.DatabaseTargetError || error instanceof DatabaseOperationError ? error.message : "Unable to read local database configuration",
    ...(error instanceof DatabaseOperationError ? error.details : {})
  }));
  process.exitCode = error.exitCode || 2;
}
