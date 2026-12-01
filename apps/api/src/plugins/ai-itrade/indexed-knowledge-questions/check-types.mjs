/* global process */
/** Read-only compiler/tooling fallback for registered Workers without node_modules.
 * Never executes application dependencies or imports credentials/runtime configuration.
 */
import { createRequire } from "node:module";
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)), repository = resolve(here, "../../../../../..");
const toolingRoot = process.env.TYPE_TOOL_ROOT ?? repository;
const require = createRequire(resolve(toolingRoot, "package.json")), ts = require("typescript");
let failed = false;
for (const config of [resolve(here, "tsconfig.json"), resolve(repository, "apps/web/app/ai-itrade/_components/indexed-knowledge-questions/tsconfig.json")]) {
  const raw = ts.readConfigFile(config, ts.sys.readFile), parsed = ts.parseJsonConfigFileContent(raw.config, ts.sys, dirname(config));
  const options = { ...parsed.options, noEmit: true, incremental: false, typeRoots: [resolve(toolingRoot, "node_modules/@types")],
    baseUrl: repository, paths: { "@aij/contracts": ["packages/contracts/src/index.ts"], "@aij/core": ["packages/core/src/index.ts"],
      "@aij/runtime-contracts": ["packages/runtime-contracts/src/index.ts"], "@aij/sdk": ["packages/sdk/src/index.ts"], "@aij/ui": ["packages/ui/src/index.ts"] } };
  const host = ts.createCompilerHost(options), fallback = file => resolve(toolingRoot, relative(repository, file));
  host.resolveModuleNames = (names, containing) => names.map(name => ts.resolveModuleName(name, containing, options, host).resolvedModule
    ?? ts.resolveModuleName(name, fallback(containing), options, host).resolvedModule);
  host.resolveTypeReferenceDirectives = (names, containing) => names.map(name => {
    const value = typeof name === "string" ? name : name.fileName;
    if (value === "next/types/global") return { resolvedFileName: resolve(toolingRoot, "node_modules/next/types/global.d.ts"), primary: true };
    return ts.resolveTypeReferenceDirective(value, containing, options, host).resolvedTypeReferenceDirective
      ?? ts.resolveTypeReferenceDirective(value, fallback(containing), options, host).resolvedTypeReferenceDirective;
  });
  const program = ts.createProgram(parsed.fileNames, options, host);
  const diagnostics = [...parsed.errors, ...ts.getPreEmitDiagnostics(program)];
  if (diagnostics.length) {
    failed = true; process.stderr.write(ts.formatDiagnosticsWithColorAndContext(diagnostics, {
      getCanonicalFileName: f => f, getCurrentDirectory: () => repository, getNewLine: () => "\n",
    }));
  }
  process.stdout.write(`${relative(repository, config)}: ${diagnostics.length} diagnostics\n`);
}
process.exitCode = failed ? 1 : 0;
