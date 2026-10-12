const { existsSync, readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { parseEnv } = require("node:util");

const repositoryRoot = resolve(__dirname, "..");

function fixedPort(environment, key, expected) {
  const value = environment[key] ?? String(expected);
  if (!/^\d+$/.test(value) || Number(value) !== expected) {
    throw new Error(`${key} must be ${expected} for the AIJ workspace`);
  }
  return expected;
}

function loopbackUrl(value, key, port, pathname) {
  let url;
  try { url = new URL(value); } catch { throw new Error(`${key} must be a valid AIJ loopback URL`); }
  if (url.protocol !== "http:" || !["localhost", "127.0.0.1"].includes(url.hostname)
    || url.port !== String(port) || url.pathname !== pathname || url.username || url.password || url.search || url.hash) {
    throw new Error(`${key} must use http://localhost:${port}${pathname === "/" ? "" : pathname} (127.0.0.1 is also allowed)`);
  }
  return url.toString().replace(/\/$/, "");
}

function resolveRuntimeEnvironment(environment = process.env) {
  const webPort = fixedPort(environment, "WEB_PORT", 3655);
  const apiPort = fixedPort(environment, "API_PORT", 3656);
  const hops = environment.TRUST_PROXY_HOPS ?? "0";
  if (!/^\d+$/.test(hops) || Number(hops) > 10) throw new Error("TRUST_PROXY_HOPS must be an integer from 0 to 10");
  const enabledPlugins = [...new Set((environment.ENABLED_PLUGINS || "").split(",").map((code) => code.trim()).filter(Boolean))];
  if (enabledPlugins.some((code) => !/^[a-z][a-z0-9-]{0,63}$/.test(code))) throw new Error("ENABLED_PLUGINS contains an invalid plugin code");
  const nodeEnv = environment.NODE_ENV || "development";
  if (!["development", "test", "production"].includes(nodeEnv)) throw new Error("NODE_ENV must be development, test or production");
  return Object.freeze({
    repositoryRoot, nodeEnv, webPort, apiPort,
    webUrl: loopbackUrl(environment.WEB_URL || `http://localhost:${webPort}`, "WEB_URL", webPort, "/"),
    apiUrl: loopbackUrl(environment.NEXT_PUBLIC_API_URL || `http://localhost:${apiPort}/api`, "NEXT_PUBLIC_API_URL", apiPort, "/api"),
    trustProxyHops: Number(hops), enabledPlugins: Object.freeze(enabledPlugins)
  });
}

function readRepositoryEnvironment(environment = process.env) {
  const file = resolve(repositoryRoot, ".env");
  const fileValues = existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
  // Parse data rather than sourcing shell commands; process env has explicit precedence.
  return { ...fileValues, ...environment };
}

function loadRuntimeEnvironment(environment = process.env) {
  return resolveRuntimeEnvironment(readRepositoryEnvironment(environment));
}

module.exports = { repositoryRoot, resolveRuntimeEnvironment, readRepositoryEnvironment, loadRuntimeEnvironment };
