// Node 24 built-in type stripping: no copied/shared node_modules and no dependency stubs.
// Only the transport-independent production domain + DTO/rules/serializer are loaded.
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";
import process from "node:process";
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\.(?:ts|js|mjs|cjs|json)$/i.test(specifier)) return nextResolve(specifier + ".ts", context);
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith(".ts")) return { format: "module", source: stripTypeScriptTypes(readFileSync(fileURLToPath(url), "utf8"), { mode: "transform" }), shortCircuit: true };
    return nextLoad(url, context);
  },
});
if (process.argv.includes("--producer")) {
  const { governanceProducerSample } = await import("./test-fixture.ts");
  const destination = new URL("./producer-sample.json", import.meta.url);
  writeFileSync(destination, JSON.stringify(await governanceProducerSample(), null, 2) + "\n");
  process.stdout.write(fileURLToPath(destination) + "\n");
} else await import("./governance-domain.test.ts");
