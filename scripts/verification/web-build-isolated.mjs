import { spawnSync } from "node:child_process";

const task = process.argv[2] ?? "AF-035";
if (process.argv.length > 3 || !["AF-035", "AF-036", "AF-037", "AF-038"].includes(task)) {
  process.stderr.write("Usage: web-build-isolated.mjs [AF-035|AF-036|AF-037|AF-038]\n");
  process.exit(2);
}
const environment = Object.fromEntries(Object.entries(process.env).filter(([key]) => /^(PATH|HOME|TMPDIR|TMP|TEMP|SystemRoot|WINDIR|CI|LANG|LC_ALL|TZ)$/i.test(key)));
environment.AIJ_NEXT_DIST_DIR = ".next-" + task.toLowerCase().replaceAll("-", "");
environment.NEXT_TELEMETRY_DISABLED = "1";
const result = spawnSync("pnpm", ["--filter", "@aij/web", "build"], { env: environment, stdio: "inherit", shell: false });
if (result.error) {
  process.stderr.write("Isolated Web build could not start: " + (result.error.code || "SPAWN_FAILED") + "\n");
  process.exitCode = 127;
} else process.exitCode = result.status ?? 1;
