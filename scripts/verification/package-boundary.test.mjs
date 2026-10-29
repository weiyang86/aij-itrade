import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const read = (path) => readFile(new URL(`../../${path}`, import.meta.url), "utf8");

test("the G12 package map gives each current capability one real owner and host", async () => {
  const boundaries = await read("docs/development/PACKAGE_BOUNDARIES.md");
  const api = await read("apps/api/src/common/interceptors/correlation.interceptor.ts");
  const apiTransform = await read("apps/api/src/common/interceptors/transform.interceptor.ts");
  const webClient = await read("apps/web/app/components/client-api.mjs");
  const webConsumer = await read("apps/web/app/components/client-workspaces.tsx");

  const ownerRows = boundaries.split("\n").filter((line) => /^\| `@aij\//.test(line));
  assert.equal(ownerRows.length, 3);
  for (const name of ["@aij/core", "@aij/contracts", "@aij/sdk"]) {
    assert.equal(ownerRows.filter((line) => line.startsWith(`| \`${name}\``)).length, 1, `${name} has exactly one owner row`);
  }
  assert.match(api, /export function resolveCorrelationId/);
  assert.match(apiTransform, /success: true, data, message: "ok"/);
  assert.match(webClient, /credentials: "include"/);
  assert.match(webConsumer, /from "\.\/client-api\.mjs"/);
  assert.match(boundaries, /apps\/api\/src\/bootstrap\.ts/);
  assert.match(boundaries, /apps\/web\/app\/components\/client-workspaces\.tsx/);
  assert.doesNotMatch(boundaries, /CompanyProfile|QingqiWorkspace|merchant/i);
});

test("source rights and descriptor dispositions are recorded without publish claims", async () => {
  const provenance = await read("docs/governance/SOURCE_PROVENANCE.md");
  const boundaries = await read("docs/development/PACKAGE_BOUNDARIES.md");
  assert.match(provenance, /cd8d006ffd3f2830dd0bdb4e62d0288e059dd9eb/);
  assert.match(provenance, /Copyright \(c\) weiyang86\. All rights reserved\./);
  assert.match(provenance, /source root has no LICENSE\/COPYING\/NOTICE/i);
  assert.match(provenance, /not copied/);
  assert.match(boundaries, /private, local-only, and marked `UNLICENSED`/);
  assert.match(boundaries, /no publish, public registry, OSS-license, or redistribution authorization is inferred/i);
});

test("workspace dependencies audited at baseline include apps and packages only", async () => {
  const workspace = await read("pnpm-workspace.yaml");
  const rootManifest = JSON.parse(await read("package.json"));
  const api = JSON.parse(await read("apps/api/package.json"));
  const web = JSON.parse(await read("apps/web/package.json"));
  assert.match(workspace, /apps\/\*/);
  assert.match(workspace, /packages\/\*/);
  assert.equal(rootManifest.private, true);
  assert.equal(Object.keys(api.dependencies).some((name) => name.startsWith("@aij/")), false);
  assert.equal(Object.keys(web.dependencies).some((name) => name.startsWith("@aij/")), false);
});
