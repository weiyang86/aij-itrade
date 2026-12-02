// Protected target, original persisted note/change/audit, and a real old-revision rejection.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createB9TestHttp } from './b9-test-http.mjs';
assert.deepEqual(process.argv.slice(2), ['--verify-saved']);
const native = JSON.parse(readFileSync('.artifacts/itrade-test/B23-native-followup.json','utf8')); assert.equal(native.status,'PASS');
const baseline = JSON.parse(readFileSync('.artifacts/itrade-test/B23-http.json','utf8')).lead;
const h=await createB9TestHttp(); await h.login(0); const enterpriseId=h.fixture.enterprises[0].id;
const path='/client/plugins/ai-itrade/leads/'+baseline.id;
const detail=(await h.client(0,'saved_followup',path+'?enterpriseId='+enterpriseId,200)).data;
assert.ok(detail.lead.note.includes(native.marker));
assert.equal(detail.lead.status,native.unchangedFollowupStatus);
const oldRevision=detail.lead.revision-1; assert.ok(oldRevision>=1);
await h.client(0,'stale_followup',path,409,{method:'PATCH',body:{enterpriseId,expectedRevision:oldRevision,status:detail.lead.status,note:detail.lead.note}});
const after=(await h.client(0,'after_conflict',path+'?enterpriseId='+enterpriseId,200)).data;
assert.deepEqual(after,detail);
const audit=await h.sql(`SELECT id,action,status,request_summary->>'correlationId' AS cid,
  before_data->>'revision' AS before,after_data->>'revision' AS after FROM audit_log
  WHERE module='ai-itrade-business' AND action='marketing-task.lead-follow-up' AND resource_id=$1
    AND request_summary->>'enterpriseId'=$2 ORDER BY created_at DESC LIMIT 1`,[baseline.id,enterpriseId]);
assert.equal(audit.rows.length,1); assert.equal(Number(audit.rows[0].after),detail.lead.revision); assert.ok(audit.rows[0].cid);
const result={status:'PASS',leadId:baseline.id,revision:detail.lead.revision,historyCount:detail.changes.length,
  savedNativeNoteUnchanged:true,stale409:true,conflictCausedNoMutation:true,originalAudit:audit.rows[0],requests:h.requests};
writeFileSync('.artifacts/itrade-test/B23-followup-evidence.json',JSON.stringify(result,null,2),{mode:0o600}); console.log(JSON.stringify(result));
