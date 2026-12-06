// Root-owned test loading adapter. Execute original source and assertions; never alter product packages.
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
const require = createRequire(resolve("package.json"));
const tsNode = require("ts-node"), originalRegister = tsNode.register;
const moduleTypes = { [resolve("packages") + "/**"]: "cjs" };
tsNode.register = (options = {}) => originalRegister({ ...options, experimentalResolver: false,
  compilerOptions: { ...options.compilerOptions, experimentalDecorators: true, emitDecoratorMetadata: true },
  moduleTypes: { ...options.moduleTypes, ...moduleTypes } });
const Module = require("node:module"), originalResolve = Module._resolveFilename;
Module._resolveFilename = function (name, parent, ...rest) {
  if (["@aij/ui", "@aij/sdk", "@aij/contracts"].includes(name)) return resolve("packages", name.slice(5), "src/index.ts");
  if (name.startsWith(".") && name.endsWith(".js") && parent?.filename?.startsWith(resolve("packages") + "/")) {
    const source = resolve(dirname(parent.filename), name.slice(0, -3) + ".ts");
    if (existsSync(source)) return source;
  }
  return originalResolve.call(this, name, parent, ...rest);
};
