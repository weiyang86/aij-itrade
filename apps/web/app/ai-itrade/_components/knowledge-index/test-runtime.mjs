import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const here = dirname(fileURLToPath(import.meta.url)), repository = resolve(here, "../../../../../..");
export const producerRoot = process.env.API_PRODUCER_ROOT ?? repository;
export const require = createRequire(import.meta.url);
const Module = require("node:module"), nativeResolve = Module._resolveFilename;
require("ts-node").register({ project: resolve(here, "tsconfig.json"), transpileOnly: true, experimentalResolver: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx", experimentalDecorators: true, emitDecoratorMetadata: true },
  moduleTypes: { [resolve(repository, "packages/ui/src/**/*.ts")]: "cjs", [resolve(repository, "packages/sdk/src/**/*.ts")]: "cjs", [resolve(repository, "packages/contracts/src/**/*.ts")]: "cjs",
    [resolve(producerRoot, "packages/sdk/src/**/*.ts")]: "cjs", [resolve(producerRoot, "packages/core/src/**/*.ts")]: "cjs" } });
require("tsconfig-paths").register({ baseUrl: repository, paths: { "@aij/ui": ["packages/ui/src/index.ts"], "@aij/contracts": ["packages/contracts/src/index.ts"] } });
// ts-node 10 cannot resolve Prisma's Node24 package #imports. Delegate only those to native Node.
const typedResolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) { return (request.startsWith("#") ? nativeResolve : typedResolve).call(this, request, ...args); };
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
/** A's real production service+serializer; no frontend wire fixtures. Pre-integration set API_PRODUCER_ROOT. */
export const producer = require(resolve(producerRoot, "apps/api/src/plugins/ai-itrade/knowledge-index/contract-sample.ts"));
export const samples = await producer.serializedContractSample();
