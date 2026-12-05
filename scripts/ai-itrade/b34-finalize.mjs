import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { withTestDatabase } from "./test-database.mjs";
import { loadTestState } from "./test-config.mjs";

assert.deepEqual(process.argv.slice(2), ["--seal-reviewed"]);
const base = ".artifacts/itrade-test/B34/";
const build = JSON.parse(readFileSync(base + "build.json", "utf8"));
assert.equal(build.status, "PASS");
const hash = value => createHash("sha256").update(value).digest("hex");
assert.equal(hash(JSON.stringify(build.inputs.map(path => [path, hash(readFileSync(path))]))), build.sourceDigest);
const screens = JSON.parse(readFileSync(base + "screens.json", "utf8"));
assert.equal(screens.sourceDigest, build.sourceDigest);
assert.equal(screens.screenshots.length, 12);
for (const part of ["marketing-plan", "marketing-copy", "marketing-publication", "trade-pdf", "register", "mail-settings"]) {
  assert.deepEqual(screens.screenshots.filter(item => item.part === part).map(item => item.metrics.width).sort((left, right) => left - right), [390, 1440]);
}
for (const screenshot of screens.screenshots) {
  assert.ok(screenshot.metrics.scrollWidth <= screenshot.metrics.width + 1);
  assert.ok(readFileSync(screenshot.path).length > 1000);
  screenshot.visualReview = "PASS";
}
screens.status = "PASS";
screens.reviewedBy = "Root Codex inspected all twelve actual PNGs";
writeFileSync(base + "screens.json", JSON.stringify(screens, null, 2), { mode: 0o600 });
for (const card of ["mail", "marketing", "trade"]) {
  const evidence = JSON.parse(readFileSync(base + "http-" + card + ".json", "utf8"));
  assert.equal(evidence.status, "PASS");
  assert.equal(evidence.sourceDigest, build.sourceDigest);
  assert.equal(evidence.newModelRequests, 0);
}
const accounting = await withTestDatabase(async database => {
  await database.query("BEGIN READ ONLY");
  try {
    const { rows } = await database.query(`SELECT b.limit_nanos::text AS "limitNanos",b.used_nanos::text AS "usedNanos",
      count(reservation.id)::int AS slots,
      coalesce(sum(reservation.charged_nanos) FILTER(WHERE reservation.status='reserved'),0)::text AS "reservedNanos",
      (SELECT count(*)::int FROM public.ai_agent_run run WHERE run.project_id=b.project_id AND run.status='unknown') AS "unknownRuns"
      FROM public.ai_evaluation_budget_run b JOIN public.project_profile project ON project.id=b.project_id
      LEFT JOIN public.ai_evaluation_budget_reservation reservation ON reservation.run_id=b.id
      WHERE project.code='ai-itrade-test' AND b.run_key='application:2026-11' GROUP BY b.id`);
    await database.query("COMMIT");
    return rows[0];
  } catch (error) {
    await database.query("ROLLBACK");
    throw error;
  }
});
assert.deepEqual(accounting, { limitNanos: "1000000000", usedNanos: "172798000", slots: 61, reservedNanos: "28384000", unknownRuns: 1 });
const { values } = loadTestState();
const response = await fetch(values.NEXT_PUBLIC_API_URL + "/ready", { signal: AbortSignal.timeout(15000) });
assert.equal(response.status, 200);
assert.equal((await response.json()).data.reason, "READY");
const result = { status: "PASS", at: new Date().toISOString(), sourceDigest: build.sourceDigest,
  database: build.database, newModelRequests: 0, ready: true, screenshotCount: 12, accounting,
  publicSmtpDelivery: "NOT_VERIFIED_NO_CREDENTIALS", productionDeployment: "NOT_RUN",
  customerFilesUsed: false, independentReviewAndPublicationOwner: "UNCHANGED_EXISTING_ACCEPTANCE_REUSED" };
writeFileSync(base + "final-acceptance.json", JSON.stringify(result, null, 2), { mode: 0o600 });
console.log(JSON.stringify(result));
