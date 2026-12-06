// Local Node 24 SSR support only. Uses this checkout's original sources and installed packages.
import { createRequire, registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
export const require = createRequire(import.meta.url);
registerHooks({ resolve(specifier, context, next) {
  if (["@aij/ui", "@aij/sdk", "@aij/contracts"].includes(specifier))
    return { url: new URL(`../../../../../../packages/${specifier.slice(5)}/src/index.ts`, import.meta.url).href, shortCircuit: true };
  if (specifier.endsWith(".js") && context.parentURL?.includes("/packages/") && specifier.startsWith(".")) {
    const source = new URL(specifier.replace(/\.js$/, ".ts"), context.parentURL);
    if (existsSync(source)) return { url: source.href, shortCircuit: true };
  }
  if (specifier.startsWith(".") && !/\.[a-z]+$/i.test(specifier) && context.parentURL?.endsWith(".ts")) {
    const source = new URL(`${specifier}.ts`, context.parentURL);
    if (existsSync(source)) return { url: source.href, shortCircuit: true };
  }
  return next(specifier, context);
} });
require("ts-node").register({ project: fileURLToPath(new URL("./tsconfig.json", import.meta.url)), transpileOnly: true, experimentalResolver: true,
  compilerOptions: { module: "commonjs", moduleResolution: "node", jsx: "react-jsx" },
  moduleTypes: { [fileURLToPath(new URL("../../../../../../packages/*/src/**", import.meta.url))]: "cjs" } });
require.extensions[".css"] = module => { module.exports = new Proxy({}, { get: (_target, key) => key === "__esModule" ? false : String(key) }); };
