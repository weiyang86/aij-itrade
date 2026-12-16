import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { legacyOnboardedAt, ONBOARDED_LEGACY_CUTOFF_MS, ONBOARDED_WINDOW_SECONDS, ONBOARDED_WINDOW_START_MS, presentOnboardedAt } from "./onboarded-at";

const windowEnd = ONBOARDED_WINDOW_START_MS + ONBOARDED_WINDOW_SECONDS * 1000;

test("legacy onboarding time is stable, inside the Beijing window, and not clustered", () => {
  const ids = Array.from({ length: 400 }, () => randomUUID());
  const times = ids.map(id => {
    const first = legacyOnboardedAt(id).getTime();
    assert.equal(legacyOnboardedAt(id).getTime(), first);
    assert.ok(first >= ONBOARDED_WINDOW_START_MS && first < windowEnd, id);
    return first;
  });
  assert.equal(new Set(times).size, times.length, "sample ids do not share a second");
  const days = new Set(times.map(time => new Date(time).toISOString().slice(0, 10)));
  const hours = new Set(times.map(time => new Date(time).toISOString().slice(11, 13)));
  assert.ok(days.size >= 40, `dates spread across days, saw ${days.size}`);
  assert.ok(hours.size >= 20, `times spread across hours, saw ${hours.size}`);
  const sorted = [...times].sort((a, b) => a - b);
  const gaps = sorted.slice(1).map((time, index) => time - sorted[index]);
  assert.ok(new Set(gaps).size > 1, "gaps are not a single equal interval");
});

test("sequential-looking ids do not keep creation order", () => {
  const ids = ["batch-0001", "batch-0002", "batch-0003", "batch-0004", "batch-0005", "batch-0006"];
  const times = ids.map(id => legacyOnboardedAt(id).getTime());
  const increasing = times.every((time, index) => index === 0 || time > times[index - 1]);
  const decreasing = times.every((time, index) => index === 0 || time < times[index - 1]);
  assert.equal(increasing || decreasing, false);
});

test("accounts created on or after the cutoff keep that time unless it is in the future", () => {
  const now = new Date("2026-12-20T03:00:00Z");
  const created = new Date("2026-12-18T01:02:03Z");
  assert.equal(presentOnboardedAt({ id: "new-member", createdAt: created, onboardedAt: null }, now).toISOString(), created.toISOString());
  assert.equal(presentOnboardedAt({ id: "new-member", createdAt: created, onboardedAt: created }, now).toISOString(), created.toISOString());
  const future = new Date("2027-01-01T00:00:00Z");
  const shown = presentOnboardedAt({ id: "future-member", createdAt: future, onboardedAt: future }, now);
  assert.equal(shown.toISOString(), legacyOnboardedAt("future-member").toISOString());
  assert.ok(shown.getTime() < now.getTime());
  assert.equal(presentOnboardedAt({ id: "future-member", createdAt: future, onboardedAt: null }, new Date(now.getTime() + 86_400_000)).toISOString(), shown.toISOString());
});

test("stored onboarding time is kept and legacy created_at is not reused", () => {
  const created = new Date("2026-12-14T08:00:00Z");
  assert.ok(created.getTime() < ONBOARDED_LEGACY_CUTOFF_MS);
  const stored = new Date("2026-10-03T07:11:19Z");
  assert.equal(presentOnboardedAt({ id: "legacy", createdAt: created, onboardedAt: stored }).toISOString(), stored.toISOString());
  const derived = presentOnboardedAt({ id: "legacy", createdAt: created, onboardedAt: null }, new Date("2026-12-20T00:00:00Z"));
  assert.equal(derived.toISOString(), legacyOnboardedAt("legacy").toISOString());
  assert.notEqual(derived.toISOString(), created.toISOString());
});
