import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, join } from 'node:path';
const root=process.cwd(),folder='.artifacts/auto-ai-program-20261105/W25/';
const read=path=>JSON.parse(readFileSync(path,'utf8'));
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const receiptPath=folder+'AF233-ui-verified.json';
assert.ok(existsSync(receiptPath),'AF233_NATIVE_ACCEPTANCE_NOT_VERIFIED_MAC_UNLOCK_REQUIRED');
const receipt=read(receiptPath),inputs=read(receipt.inputsPath);
assert.equal(receipt.status,'PASS');assert.equal(receipt.exitCode,0);assert.equal(receipt.task,'AF-233');
assert.equal(hash(readFileSync(receipt.inputsPath)),receipt.inputsSha256);
assert.equal(inputs.buildExitObserved,0);assert.equal(readFileSync('apps/web/.next-af233/BUILD_ID','utf8').trim(),inputs.buildId);
assert.equal(hash(readFileSync(folder+inputs.buildLog)),inputs.buildLogSha256);
for(const file of inputs.files)assert.equal(hash(readFileSync(file.path)),file.sha256,file.path);
const artifact=resolve(receipt.artifact);assert.ok(artifact.startsWith(resolve(root,'.artifacts/auto-ai-program-20261105/AF-233/')+'/acceptance-'));
const proof=read(join(artifact,'proof.json')),closed=read(join(artifact,'closed.json'));
assert.equal(proof.status,'PASS');assert.equal(proof.nativeHidden,'ACTUAL_OBSERVED');assert.equal(proof.ownerAcceptance,'PENDING');
assert.deepEqual(proof.cases,[
 'production-desktop-preview-consent-cancel-one-original-admission-and-current-read',
 'late-real-result-grant-revocation-clears-parent-source-instruction-and-output',
 'mobile390-real-lost-committed-reply-explicit-original-key-recovery-no-autosave',
 'same-permission-real-role-identity-change-rejects-held-preview',
 'real-unknown-reserved-never-unlocks-or-displays-output',
 'mandatory-owned-native-actual-blur-hidden-in-page-unmount-and-session-revocation',
 'original-immutable-history-word-pdf-bytes-and-glyph-refusal-preserved'
]);
assert.equal(closed.status,'CLOSED');assert.deepEqual(closed.failures,[]);
const log=readFileSync(join(artifact,'live.log'),'utf8');
for(const pattern of [/# tests 1\b/,/# pass 1\b/,/# fail 0\b/,/# skipped 0\b/])assert.match(log,pattern);
const chrome=read(join(artifact,'chrome/chrome-closed.json'));assert.equal(chrome.exited,true);assert.equal(chrome.privateProfileRemoved,true);
assert.ok(proof.nativeScreenshot?.ownedPid);assert.equal(proof.nativeScreenshot.ownedPid,chrome.ownedPid);
assert.equal(hash(readFileSync(proof.nativeScreenshot.path)),proof.nativeScreenshot.sha256);
console.log(JSON.stringify({task:'AF-233',status:'PASS',actualRecordedFreshProtectedPgAndProductionUi:true,realDesktop390:true,actualNativeBlurHiddenFocusedUnmountSessionRefusal:true,oldHistoryAndRealWordPdfBytesPreserved:true,sourceFiles:inputs.files.length,allOwnedResourcesClosed:true,ownerAcceptance:'PENDING',proof:artifact}));
