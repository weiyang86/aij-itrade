import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root } from '../../ai-itrade/test-config.mjs';
import { withTestDatabase } from '../../ai-itrade/test-database.mjs';

const read = name => JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/' + name), 'utf8'));
const http = read('B11-review-http.json'), denial = read('B11-review-denials.json'), native = read('B11-review-native.json');
assert.equal(http.status, 'PASS'); assert.equal(denial.status, 'PASS'); assert.equal(native.status, 'PASS');
assert.ok(http.requests.length >= 30 && denial.requests.length >= 15);
assert.ok([...http.requests, ...denial.requests].every(row => row.pass &&
  (Array.isArray(row.expected) ? row.expected : [row.expected]).includes(row.status)));
assert.deepEqual(http.modelBefore, http.modelAfter);
assert.ok(denial.cleanups.every(row => ['RESTORED_EXACT_PRETEST', 'REENABLED_PREVIOUSLY_ACTIVE_ONLY', 'REMOVED'].includes(row.status)));
assert.equal(native.selfReview.creatorOrSubmitterWarningVisible, true); assert.equal(native.selfReview.saveDisabled, true);
assert.equal(native.patternMismatch, false);
for (const width of [1440, 390]) {
  const screen = native.screens.find(row => row.cssWidth === width); assert.ok(screen?.visuallyReviewed);
  const png = readFileSync(resolve(root, screen.path)); assert.equal(png.subarray(1, 4).toString(), 'PNG');
  const pixels = { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
  // Native screenshots may omit the desktop system scrollbar slot; record real pixels, never resize.
  assert.ok(pixels.width === width || (width === 1440 && pixels.width === 1425));
  assert.equal(pixels.height, screen.cssHeight); assert.ok(screen.metadataValueWidth >= (width === 1440 ? 500 : 200));
}
const result = await withTestDatabase(async db => {
  const { rows: decisions } = await db.query(`SELECT d.decision,d.reason,d.reviewer_member_id,a.created_by_member_id,a.submitted_by_member_id
    FROM ai_itrade_campaign_review_decision d JOIN ai_itrade_campaign_review a ON a.id=d.review_id
    WHERE d.review_id=$1 AND a.campaign_id=$2`, [native.nativeApproval.reviewId, native.nativeApproval.campaignId]);
  assert.equal(decisions.length, 1); const row = decisions[0];
  assert.equal(row.decision, 'approved'); assert.equal(row.reason, native.nativeApproval.reason);
  assert.equal(row.reviewer_member_id, native.nativeApproval.reviewerMemberId);
  assert.notEqual(row.reviewer_member_id, row.created_by_member_id); assert.notEqual(row.reviewer_member_id, row.submitted_by_member_id);
  const { rows: faults } = await db.query("SELECT tgname FROM pg_trigger WHERE tgrelid='audit_log'::regclass AND tgname LIKE 'b11_audit_%'");
  assert.equal(faults.length, 0);
  const { rows: grants } = await db.query(`SELECT m.member_id FROM client_workspace_membership m
    JOIN client_workspace_role_permission g ON g.role_id=m.role_id AND g.deleted_at IS NULL
    JOIN client_workspace_permission p ON p.id=g.permission_id AND p.status='active' AND p.deleted_at IS NULL
    WHERE p.code='plugin.ai-itrade.campaign.review' AND m.status='active' AND m.disabled_at IS NULL
      AND m.removed_at IS NULL AND m.deleted_at IS NULL`);
  assert.deepEqual(grants.map(g => g.member_id), [native.nativeApproval.reviewerMemberId]);
  return { nativeDecisionBoundToRealDatabase: true, independentSameNamespaceIdentities: true, temporaryAuditFaultsRemoved: true, explicitSyntheticReviewerOnly: true };
});
console.log(JSON.stringify({ status: 'PASS', realRequests: http.requests.length + denial.requests.length,
  realChecks: http.checks.length + denial.checks.length, native1440And390VisuallyReviewed: true, result,
  finalCleanHeadCapture: 'REQUIRED_AT_BATCH_EXIT', newInferenceRequests: 0 }));
