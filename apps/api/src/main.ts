import { Logger } from "@nestjs/common";
import { loadRuntimeEnvironment } from "../../../scripts/runtime-environment.cjs";
import { createApplication } from "./bootstrap";

async function bootstrap() {
  const runtime = loadRuntimeEnvironment();
  const app = await createApplication();
  await app.listen(runtime.apiPort, "127.0.0.1");
  Logger.log(`AIJ Foundation API listening on ${runtime.apiUrl} (process health only)`, "Bootstrap");
}

void bootstrap().catch((error: unknown) => {
  const failure = error instanceof Error ? error : new Error("Unknown AIJ startup failure");
  Logger.error("AIJ API startup failed", failure.stack, "Bootstrap");
  process.exitCode = 1;
});
