import { spawnSync } from "node:child_process";

const environment = Object.fromEntries(Object.entries(process.env).filter(([key]) => /^(PATH|HOME|TMPDIR|TMP|TEMP|SystemRoot|WINDIR|CI|LANG|LC_ALL|TZ)$/i.test(key)));
environment.AIJ_NEXT_DIST_DIR = ".next-af035";
environment.NEXT_TELEMETRY_DISABLED = "1";
const result = spawnSync("pnpm", ["--filter", "@aij/web", "build"], { env: environment, stdio: "inherit", shell: false });
if (result.error) {
  process.stderr.write("Isolated Web build could not start: " + (result.error.code || "SPAWN_FAILED") + "\n");
  process.exitCode = 127;
} else process.exitCode = result.status ?? 1;
