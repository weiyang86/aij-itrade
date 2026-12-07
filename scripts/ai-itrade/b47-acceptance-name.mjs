// Explicit user-requested fixture correction, not a new profile implementation.
// Original MemberUser remains the single identity owner; only the isolated QA account is changed.
import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { readSyntheticCredentials } from "./test-seed.mjs";
import { withTestDatabase } from "./test-database.mjs";
assert.deepEqual(process.argv.slice(2),["--execute"]);
const path=".artifacts/itrade-test/B47/account-name.json";assert.equal(existsSync(path),false,"Inspect prior correction before any repeat");
const account=readSyntheticCredentials().clients[0];
const result=await withTestDatabase(async db=>{
  await db.query("BEGIN");
  try {
    const before=(await db.query("SELECT id,nickname,token_version FROM member_user WHERE id=$1 AND deleted_at IS NULL FOR UPDATE",[account.id])).rows[0];
    assert.ok(before);assert.ok(["合成测试管理员","林斌"].includes(before.nickname));
    const membership=await db.query("SELECT 1 FROM client_workspace_membership WHERE member_id=$1 AND deleted_at IS NULL",[account.id]);assert.ok(membership.rowCount);
    const updated=(await db.query("UPDATE member_user SET nickname=$1,updated_at=now() WHERE id=$2 AND nickname=$3 RETURNING id,nickname,token_version",["林斌",account.id,before.nickname])).rows[0];
    assert.equal(updated.nickname,"林斌");assert.equal(updated.token_version,before.token_version);
    await db.query("COMMIT");return {status:"PASS",memberId:account.id,from:before.nickname,to:updated.nickname,tokenVersionPreserved:true,scope:"original isolated synthetic QA account only",authorization:"Explicit user request in B47",at:new Date().toISOString()};
  }catch(error){await db.query("ROLLBACK");throw error;}
});
writeFileSync(path,JSON.stringify(result,null,2),{mode:0o600});console.log(JSON.stringify(result));
