import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { root } from '../../ai-itrade/test-config.mjs';
import { withTestDatabase } from '../../ai-itrade/test-database.mjs';
const read = name => JSON.parse(readFileSync(resolve(root, '.artifacts/itrade-test/' + name), 'utf8'));
const http = read('B11-publication-acceptance.json'), denial = read('B11-publication-denials.json'), native = read('B11-publication-native.json');
for (const result of [http, denial, native]) assert.equal(result.status, 'PASS');
assert.equal(http.requests.length, 89); assert.equal(http.checks.length, 18);
assert.equal(denial.requests.length, 38); assert.equal(denial.checks.length, 6);
assert.ok([...http.requests, ...denial.requests].every(r => r.pass && (Array.isArray(r.expected) ? r.expected : [r.expected]).includes(r.status)));
assert.ok(http.checks.every(row => row.status === 'PASS'));
assert.deepEqual(http.evidence.modelBefore, http.evidence.modelAfter);
assert.ok(http.cleanup.every(r => ['REMOVED_EXACT', 'NOT_CREATED'].includes(r.status)));
assert.ok(denial.cleanup.every(r => ['RESTORED_EXACT_PRETEST', 'REENABLED_PREVIOUSLY_ACTIVE_ONLY'].includes(r.status)));
assert.equal(denial.requests.at(-1).status, 429); assert.equal(denial.temporaryDisabled, false);
for (const name of ['publicConsentChecked', 'tabReachedSubmitButton', 'keyboardEnterSubmitted', 'publicReceiptObserved', 'followupKeyboardSaved',
  'realLogoutObserved', 'realEmailPasswordRelogin', 'afterReloginRevisionAndNoteReRead', 'csvDownloadObserved']) assert.equal(native.nativeLead[name], true);
assert.equal(native.nativePublication.keyboardEnter, true);
for (const screen of native.screens) {
  assert.equal(screen.visuallyReviewed, true);
  const png = readFileSync(resolve(root, screen.path)); assert.equal(png.subarray(1, 4).toString(), 'PNG');
  assert.equal(png.readUInt32BE(16), screen.pixelWidth); assert.equal(png.readUInt32BE(20), screen.pixelHeight);
  assert.ok([1440, 390].includes(screen.cssWidth));
}
const actual = await withTestDatabase(async db => {
  const { rows: [publication] } = await db.query('SELECT id,review_id,campaign_id,status,published_by_member_id FROM ai_itrade_campaign_publication WHERE id=$1', [native.nativePublication.id]);
  assert.equal(publication.status, 'published'); assert.equal(publication.review_id, native.nativePublication.reviewId);
  assert.equal(publication.campaign_id, native.nativePublication.campaignId); assert.equal(publication.published_by_member_id, native.nativePublication.publisherMemberId);
  const { rows: [lead] } = await db.query('SELECT publication_id,revision,status,note FROM ai_itrade_lead WHERE id=$1', [native.nativeLead.id]);
  assert.equal(lead.publication_id, publication.id); assert.equal(lead.revision, 2); assert.equal(lead.status, 'contacted'); assert.equal(lead.note, native.nativeLead.note);
  const { rows: changes } = await db.query('SELECT revision,status,note,actor_member_id FROM ai_itrade_lead_change WHERE lead_id=$1', [native.nativeLead.id]);
  assert.equal(changes.length, 1); assert.equal(changes[0].revision, lead.revision); assert.equal(changes[0].note, lead.note);
  assert.equal(changes[0].actor_member_id, publication.published_by_member_id);
  const { rows: faults } = await db.query("SELECT tgname FROM pg_trigger WHERE tgrelid='audit_log'::regclass AND (tgname LIKE 'b11v_audit_%' OR tgname LIKE 'b11_audit_%')");
  assert.equal(faults.length, 0);
  const { rows: [actor] } = await db.query('SELECT status FROM member_user WHERE id=$1', [publication.published_by_member_id]); assert.equal(actor.status, 'active');
  return { nativeWritesPersisted: true, originalAuditFaultsRemoved: true, originalActorActive: true };
});
console.log(JSON.stringify({ status: 'PASS', realHttpRequests: 127, realHttpChecks: 24, actual, nativeKeyboardAndRelogin: true,
  screenshots: native.screens.length, newModelRequests: 0, finalCleanHeadScreenshots: 'REQUIRED_AT_BATCH_EXIT',
  originalTaskResultInvalidation: 'NOT_RUN_PRESERVED_EXISTING_REAL_SOURCE' }));
