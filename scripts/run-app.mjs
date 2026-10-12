import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import environment from "./runtime-environment.cjs";

const [application, command] = process.argv.slice(2);
if (!["api", "web"].includes(application) || !["dev", "start", "build"].includes(command)) {
  throw new Error("Usage: run-app.mjs <api|web> <dev|start|build>");
}
const values = environment.readRepositoryEnvironment();
const runtime = environment.resolveRuntimeEnvironment(values);
if (runtime.enabledPlugins.length) {
  throw new Error("No plugins have been migrated in F01; ENABLED_PLUGINS must be empty");
}
const workingDirectory = resolve(runtime.repositoryRoot, "apps", application);
const require = createRequire(resolve(workingDirectory, "package.json"));
const port = application === "api" ? runtime.apiPort : runtime.webPort;
if (command !== "build") {
  const probe = createServer();
  await new Promise((accept, reject) => {
    probe.once("error", () => reject(new Error(`AIJ port ${port} is occupied; existing processes were left untouched`)));
    probe.listen(port, "127.0.0.1", () => probe.close(accept));
  });
}
const binary = application === "api"
  ? (command === "start" ? resolve(workingDirectory, "dist/main.js") : require.resolve("@nestjs/cli/bin/nest.js"))
  : require.resolve("next/dist/bin/next");
const args = application === "api"
  ? (command === "start" ? [] : command === "dev" ? ["start", "--watch"] : ["build"])
  : command === "build" ? ["build", "--webpack"] : [command, "--webpack", "--port", String(port), "--hostname", "127.0.0.1"];
// `next start` does not accept the webpack build selector.
if (application === "web" && command === "start") args.splice(1, 1);
const child = spawn(process.execPath, [binary, ...args], {
  cwd: workingDirectory,
  stdio: "inherit",
  env: { ...values, NODE_ENV: command === "build" || command === "start" ? "production" : "development", WEB_PORT: String(runtime.webPort), API_PORT: String(runtime.apiPort), WEB_URL: runtime.webUrl, NEXT_PUBLIC_API_URL: runtime.apiUrl }
});
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => child.kill(signal));
child.once("error", (error) => { console.error(error.message); process.exitCode = 1; });
child.once("exit", (code, signal) => { process.exitCode = code ?? (signal ? 1 : 0); });
