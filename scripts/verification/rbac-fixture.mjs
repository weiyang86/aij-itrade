// AF-014 synthetic acceptance accounts only; not a production admin-creation service.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { acceptanceRecord, assertLocalPath, readDatabaseEnvironment, repositoryRoot, withDatabase } from "../database/connection.mjs";
import { seedDatabase, validateInitialPassword } from "../database/seed.mjs";

const require = createRequire(join(repositoryRoot, "apps/api/package.json")), bcrypt = require("bcryptjs");
export async function prepareRbacFixture(id) {
  const lease = acceptanceRecord("test", id); assert.equal(lease.task, "AF-014");
  const seed = await seedDatabase({ mode: "test", acceptanceId: id, generateCredentials: true });
  const path = join(repositoryRoot, ".local-data/seed/test", lease.database, "rbac-accounts.json");
  assertLocalPath(path); execFileSync("git", ["--no-optional-locks", "check-ignore", "--quiet", path], { cwd: repositoryRoot });
  const saved = existsSync(path) ? JSON.parse(readFileSync(path)) : undefined;
  if (saved) {
    assert.equal(saved.task, "AF-014"); assert.equal(saved.repository, repositoryRoot); assert.equal(saved.database, lease.database); assert.equal(saved.instanceId, lease.instanceId);
    assert.deepEqual(saved.accounts.map(a => a.username), ["af014-reader", "af014-no-access"]);
    saved.accounts.forEach(a => validateInitialPassword(a.password));
  }
  await withDatabase("test", readDatabaseEnvironment("test", process.env, id), async client => {
    await client.query("BEGIN");
    try {
      await client.query("SELECT pg_advisory_xact_lock(hashtext('aij-af014-fixture'))");
      const users = (await client.query("SELECT username FROM public.sys_user WHERE username=ANY($1::text[])", [["af014-reader", "af014-no-access"]])).rows;
      if (users.length) { assert.ok(saved && users.length === 2, "Existing fixture accounts require their original local credentials; no reset"); await client.query("COMMIT"); return; }
      assert.equal((await client.query("SELECT count(*)::int AS count FROM public.sys_role WHERE role_code=ANY($1::text[])", [["af014_reader", "super_admin"]])).rows[0].count, 0, "Reserved fixture role conflict; no overwrite");
      const record = saved ?? { task: "AF-014", repository: repositoryRoot, database: lease.database, instanceId: lease.instanceId,
        accounts: [{ username: "af014-reader", role: "af014_reader", password: "R7-" + randomBytes(24).toString("hex") },
          { username: "af014-no-access", role: "super_admin", password: "D8-" + randomBytes(24).toString("hex") }] };
      if (!saved) { mkdirSync(join(path, ".."), { recursive: true, mode: 0o700 }); writeFileSync(path, JSON.stringify(record, null, 2) + "\n", { flag: "wx", mode: 0o600 }); }
      const permissionId = (await client.query("SELECT id FROM public.sys_permission WHERE permission_code=$1 AND status='active'", ["aij.bootstrap.admin"])).rows[0]?.id; assert.ok(permissionId);
      for (const account of record.accounts) {
        const userId = randomUUID(), roleId = randomUUID();
        await client.query("INSERT INTO public.sys_user (id,username,password_hash,real_name,status,is_super_admin,updated_at) VALUES ($1,$2,$3,$4,'active',false,CURRENT_TIMESTAMP)", [userId, account.username, await bcrypt.hash(validateInitialPassword(account.password), 12), "AF-014 合成验收账号"]);
        await client.query("INSERT INTO public.sys_role (id,role_code,role_name,updated_at) VALUES ($1,$2,$3,CURRENT_TIMESTAMP)", [roleId, account.role, "AF-014 合成角色"]);
        await client.query("INSERT INTO public.sys_user_role (id,user_id,role_id) VALUES ($1,$2,$3)", [randomUUID(), userId, roleId]);
        if (account.username === "af014-reader") await client.query("INSERT INTO public.sys_role_permission (id,role_id,permission_id) VALUES ($1,$2,$3)", [randomUUID(), roleId, permissionId]);
      }
      await client.query("COMMIT");
    } catch (error) { await client.query("ROLLBACK"); throw error; }
  }, { acceptanceId: id });
  return { seed, initialPasswordFile: seed.credentials.file, accounts: [
    { username: "af014-reader", role: "af014_reader", expectedCatalog: 200, initialPasswordFile: path },
    { username: "af014-no-access", role: "super_admin", expectedCatalog: 403, initialPasswordFile: path }
  ] };
}
