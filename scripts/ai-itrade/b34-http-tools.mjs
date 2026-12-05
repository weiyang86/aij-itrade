import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { loadTestState } from "./test-config.mjs";
import { withTestDatabase } from "./test-database.mjs";

export function createB34Evidence(card) {
  assert.ok(["mail", "trade", "marketing"].includes(card));
  const build = JSON.parse(readFileSync(".artifacts/itrade-test/B34/build.json", "utf8"));
  assert.equal(build.status, "PASS");
  const output = { status: "IN_PROGRESS", at: new Date().toISOString(), sourceDigest: build.sourceDigest,
    database: build.database, newModelRequests: 0, checks: [], calls: [] };
  const save = () => writeFileSync(".artifacts/itrade-test/B34/http-" + card + ".json", JSON.stringify(output, null, 2), { mode: 0o600 });
  return { output, save };
}

export function createB34Http(calls) {
  const { values } = loadTestState();
  const namespace = "b34_" + randomUUID().replaceAll("-", "");
  return async function request(name, path, expected, { method = "GET", body, cookie, csrf, origin = values.WEB_URL, browser = false, headers = {} } = {}) {
    await withTestDatabase(async () => {});
    const correlationId = namespace + "_" + name;
    const response = await fetch(values.NEXT_PUBLIC_API_URL + path, { method, redirect: "error", signal: AbortSignal.timeout(30000),
      headers: { origin, "content-type": "application/json", "x-correlation-id": correlationId,
        ...(cookie ? { cookie } : {}), ...(csrf ? { "x-aij-csrf": csrf } : {}), ...(browser ? { "x-aij-client": "web" } : {}), ...headers },
      ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }) });
    const text = await response.text();
    const envelope = JSON.parse(text);
    calls.push({ name, method, path: path.split("?")[0], status: response.status, expected, correlationId });
    assert.equal(response.status, expected, name + ": " + (envelope.error?.code ?? envelope.code ?? response.status));
    assert.equal(response.headers.get("x-correlation-id"), correlationId);
    return { data: envelope.data, envelope, cookie: response.headers.getSetCookie().map(value => value.split(";")[0]).join("; ") };
  };
}
