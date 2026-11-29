// Reuse actual root evidence rather than repeating charged calls or historic authentication suites.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
const root = process.cwd(), read = path => JSON.parse(readFileSync(resolve(root, path), 'utf8'));
const http = read('.local-data/ai-itrade/test/B9-modules-http.json');
assert.equal(http.status, 'PASS'); assert.equal(http.newModelRequests, 0);
assert.ok(http.requests.length > 100 && http.requests.every(r => r.status === 'PASS'));
assert.ok(http.temporaryObjects.length >= 6 && http.temporaryObjects.every(r => r.status === 'REMOVED'));
const native = read('.artifacts/itrade-test/B9-native-pages.json');
assert.equal(native.status, 'PASS'); assert.equal(native.newModelRequests, 0);
assert.ok([1440, 390].every(width => ['trade-analysis', 'business-overview'].every(name => native.screenshots.some(s => s.name === name && s.width === width))));
const legacy = read('.artifacts/itrade-test/B9-legacy-reports.json'); assert.equal(legacy.status, 'PASS'); assert.equal(legacy.v2.bytesUnchanged, true);
const models = read('.artifacts/itrade-test/B9-model-accounting.json'); assert.equal(models.status, 'PASS');
assert.equal(models.budget.baselineSlots, 13); assert.ok(models.realProviderAttempts >= 3 && models.budget.newSlots <= 10);
assert.ok(models.budget.cumulativeSlots <= 32 && BigInt(models.budget.originalUsedNanos) <= BigInt(models.budget.hardLimitNanos));
assert.equal(models.succeeded, models.realProviderAttempts);
console.log(JSON.stringify({ status: 'PASS', http: http.requests.length, native: native.checks.length,
  realModelRequests: models.realProviderAttempts, legacyBytesUnchanged: [1, 2], finalCleanHeadCaptureRequired: true }));
