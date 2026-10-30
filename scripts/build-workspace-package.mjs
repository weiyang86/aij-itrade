import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const repositoryRoot = resolve(fileURLToPath(new URL("../", import.meta.url)));

const requested = process.argv[2];
if (!requested || isAbsolute(requested)) throw new Error("Usage: node scripts/build-workspace-package.mjs packages/<name>");
const packageDirectory = resolve(repositoryRoot, requested);
const packageRelative = relative(resolve(repositoryRoot, "packages"), packageDirectory);
assert(packageRelative && !packageRelative.startsWith(".."), "Only workspace packages may be built here");
const manifest = JSON.parse(readFileSync(join(packageDirectory, "package.json"), "utf8"));
assert.match(manifest.name, /^@aij\/[a-z0-9-]+$/);
assert.equal(manifest.private, true);
assert.equal(manifest.license, "UNLICENSED");

const sourcePath = join(packageDirectory, "src", "index.ts");
const source = readFileSync(sourcePath, "utf8");
const outputDirectory = join(packageDirectory, "dist");
rmSync(outputDirectory, { recursive: true, force: true });
mkdirSync(outputDirectory, { recursive: true });

for (const [module, fileName] of [[ts.ModuleKind.ES2022, "index.mjs"], [ts.ModuleKind.CommonJS, "index.cjs"]]) {
  const result = ts.transpileModule(source, {
    fileName: sourcePath,
    compilerOptions: { module, target: ts.ScriptTarget.ES2022, strict: true, esModuleInterop: true },
    reportDiagnostics: true
  });
  const errors = (result.diagnostics ?? []).filter((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error);
  if (errors.length) throw new Error(ts.formatDiagnosticsWithColorAndContext(errors, {
    getCurrentDirectory: () => repositoryRoot, getCanonicalFileName: (value) => value, getNewLine: () => "\n"
  }));
  writeFileSync(join(outputDirectory, fileName), result.outputText);
}

const declarationDirectory = join(outputDirectory, ".declarations");
mkdirSync(declarationDirectory, { recursive: true });
const program = ts.createProgram([sourcePath], {
  target: ts.ScriptTarget.ES2022,
  module: ts.ModuleKind.NodeNext,
  moduleResolution: ts.ModuleResolutionKind.NodeNext,
  declaration: true,
  emitDeclarationOnly: true,
  strict: true,
  skipLibCheck: true,
  types: manifest.devDependencies?.["@types/node"] ? ["node"] : [],
  lib: ["lib.es2022.d.ts", "lib.dom.d.ts"],
  rootDir: dirname(sourcePath),
  outDir: declarationDirectory
});
const diagnostics = [...ts.getPreEmitDiagnostics(program)];
const emitted = program.emit(undefined, undefined, undefined, true);
diagnostics.push(...emitted.diagnostics);
const errors = diagnostics.filter((diagnostic) => diagnostic.category === ts.DiagnosticCategory.Error);
if (errors.length) throw new Error(ts.formatDiagnosticsWithColorAndContext(errors, {
  getCurrentDirectory: () => repositoryRoot, getCanonicalFileName: (value) => value, getNewLine: () => "\n"
}));
const declarationPath = join(declarationDirectory, "index.d.ts");
const declaration = readFileSync(declarationPath, "utf8");
for (const fileName of ["index.d.ts", "index.d.mts", "index.d.cts"]) writeFileSync(join(outputDirectory, fileName), declaration);
rmSync(declarationDirectory, { recursive: true, force: true });
console.log(JSON.stringify({ package: manifest.name, outputs: ["dist/index.mjs", "dist/index.cjs", "dist/index.d.ts", "dist/index.d.mts", "dist/index.d.cts"] }));
