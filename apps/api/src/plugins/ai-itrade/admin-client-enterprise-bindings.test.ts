import assert from "node:assert/strict";
import test from "node:test";
import { NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { readClientEnterpriseBindings } from "./admin-client-enterprise-bindings";

const projectId = "test-project";
const namespace = "ai-itrade:test";
const memberIds = ["member-in-page", "unbound-member"];
const actor = { id: "scoped-admin", isSuperAdmin: false, effectivePermissions: ["admin.workspace.read"] };
const plugins = {
  projectId: async () => projectId,
  assertEnabledInTransaction: async (_tx: Prisma.TransactionClient, id: string, code: string) => {
    assert.equal(id, projectId);
    assert.equal(code, "ai-itrade");
  }
};

test("the directory reads registered home companies only for the current page and within active workspace grants", async () => {
  let scope: Prisma.AdminWorkspaceGrantWhereInput | undefined;
  const tx = { iTradeMemberHome: { findMany: async (query: Prisma.ITradeMemberHomeFindManyArgs) => {
    assert.equal(query.where?.projectId, projectId);
    assert.deepEqual(query.where?.memberId, { in: memberIds });
    assert.deepEqual(query.select, { memberId: true, enterprise: { select: { name: true } } });
    const enterprise = (query.where?.enterprise as Prisma.ITradeEnterpriseScalarRelationFilter).is!;
    const workspace = (enterprise.workspace as Prisma.ClientWorkspaceScalarRelationFilter).is!;
    assert.equal(enterprise.status, "active");
    assert.equal(workspace.kind, "organization");
    assert.equal(workspace.deletedAt, null);
    scope = workspace.adminGrants?.some;
    return [{ memberId: memberIds[0], enterprise: { name: "合成企业" } }];
  } } } as unknown as Prisma.TransactionClient;

  assert.deepEqual(await readClientEnterpriseBindings(tx, plugins, actor, namespace, memberIds),
    new Map([[memberIds[0], "合成企业"]]));
  assert.equal(scope?.sysUserId, actor.id);
  assert.equal(scope?.projectId, projectId);
  assert.equal(scope?.namespace, namespace);
  assert.equal(scope?.status, "active");
  assert.deepEqual(scope?.mode, { in: ["read", "manage"] });

  await readClientEnterpriseBindings(tx, plugins, { ...actor, isSuperAdmin: true }, namespace, memberIds);
  assert.equal(scope, undefined);
});

test("missing workspace read permission or a disabled plugin suppresses the binding lookup", async () => {
  const tx = { iTradeMemberHome: { findMany: async () => assert.fail("binding query should not be called") } } as unknown as Prisma.TransactionClient;
  assert.equal(await readClientEnterpriseBindings(tx, plugins, { ...actor, effectivePermissions: [] }, namespace, memberIds), undefined);
  const disabled = { ...plugins, assertEnabledInTransaction: async () => { throw new NotFoundException(); } };
  assert.equal(await readClientEnterpriseBindings(tx, disabled, actor, namespace, memberIds), undefined);
});
