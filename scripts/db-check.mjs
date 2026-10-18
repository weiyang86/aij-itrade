import environment from "./runtime-environment.cjs";

// No connector, driver, service startup or SQL belongs in this configuration-only CLI.
try {
  const args = process.argv.slice(2);
  if (args.filter((arg) => arg === "--").length > 1 ||
      args.filter((arg) => arg !== "--").length !== 1) {
    throw new environment.DatabaseTargetError("Usage: pnpm run db:check -- dev|test (one optional --)");
  }
  const target = environment.resolveDatabaseEnvironment(
    args.find((arg) => arg !== "--"),
    environment.readRepositoryEnvironment()
  );
  console.log(JSON.stringify({ status: "CONFIG_VALID", connectionAttempted: false, target }));
} catch (error) {
  console.error(JSON.stringify({
    status: "REJECTED", connectionAttempted: false,
    reason: error instanceof environment.DatabaseTargetError ? error.message : "Unable to read local database configuration"
  }));
  process.exitCode = 2;
}
