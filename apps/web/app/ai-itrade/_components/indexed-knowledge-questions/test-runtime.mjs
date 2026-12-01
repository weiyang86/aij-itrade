import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const here = dirname(fileURLToPath(import.meta.url)), repository = resolve(here, "../../../../../..");
export const require = createRequire(import.meta.url);
const Module = require("node:module"), nativeResolve = Module._resolveFilename;
require("ts-node").register({ project: resolve(here, "tsconfig.json"), transpileOnly: true, experimentalResolver: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx", experimentalDecorators: true, emitDecoratorMetadata: true },
  moduleTypes: { [resolve(repository, "packages/sdk/src/**/*.ts")]: "cjs", [resolve(repository, "packages/contracts/src/**/*.ts")]: "cjs",
    [resolve(repository, "packages/core/src/**/*.ts")]: "cjs", [resolve(repository, "packages/ui/src/**/*.ts")]: "cjs" } });
require("tsconfig-paths").register({ baseUrl: repository, paths: { "@aij/contracts": ["packages/contracts/src/index.ts"], "@aij/ui": ["packages/ui/src/index.ts"] } });
const typedResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) { return (request.startsWith("#") ? nativeResolve : typedResolve).call(this, request, ...args); };
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
// Actual API DTO -> service -> projection -> JSON. No handwritten successful wire fixture.
export const producer = require(resolve(repository, "apps/api/src/plugins/ai-itrade/indexed-knowledge-questions/contract-sample.ts"));
export const samples = await producer.serializedContractSample();
