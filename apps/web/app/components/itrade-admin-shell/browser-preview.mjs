// Targeted in-memory component bundle; no Next app build, route edits or output files.
import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const webpack = require("webpack");
const { Volume, createFsFromVolume } = require("memfs");
const directory = fileURLToPath(new URL(".", import.meta.url));
const compiler = webpack({ mode: "development", devtool: false, context: directory,
  entry: "./browser-fixture.jsx", output: { path: "/itrade-shell-fixture", filename: "fixture.js" },
  resolve: { extensions: [".tsx", ".ts", ".jsx", ".js"] },
  module: { rules: [{ test: /\.[jt]sx?$/, exclude: /node_modules/, use: fileURLToPath(new URL("./browser-loader.mjs", import.meta.url)) },
    { test: /\.css$/, use: fileURLToPath(new URL("./browser-loader.mjs", import.meta.url)) }] },
  plugins: [new webpack.DefinePlugin({ "process.env.__NEXT_TRAILING_SLASH": "false", "process.env.__NEXT_ROUTER_BASEPATH": '""' }),
    new webpack.ProvidePlugin({ process: require.resolve("next/dist/build/polyfills/process") })],
});
const memory = createFsFromVolume(new Volume());
compiler.outputFileSystem = memory;
await new Promise((resolve, reject) => compiler.run((error, stats) => {
  if (error || stats.hasErrors()) reject(error ?? new Error(stats.toString({ all: false, errors: true })));
  else resolve();
}));
await new Promise((resolve, reject) => compiler.close(error => error ? reject(error) : resolve()));
const css = readFileSync(new URL("./itrade-admin-frame.module.css", import.meta.url), "utf8");
const legacyCss = readFileSync(new URL("../../globals.css", import.meta.url), "utf8");
const html = `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>B4 合成组件测试</title><style>${legacyCss}\n${css}</style><div id="root"></div><script src="/fixture.js"></script></html>`;
const server = createServer((request, response) => {
  if (request.url === "/fixture.js") { response.setHeader("Content-Type", "text/javascript"); response.end(memory.readFileSync("/itrade-shell-fixture/fixture.js")); }
  else if (request.url === "/") { response.setHeader("Content-Type", "text/html; charset=utf-8"); response.end(html); }
  else { response.statusCode = 404; response.end(); }
});
server.listen(0, "127.0.0.1", () => console.log(`Synthetic component fixture: http://127.0.0.1:${server.address().port}`));
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => server.close());
