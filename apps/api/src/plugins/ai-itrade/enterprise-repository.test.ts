import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { ForbiddenException, ServiceUnavailableException, UnauthorizedException } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { ModuleRef } from "@nestjs/core";
import type { ClientRequest } from "../../client-auth/client-auth.security";
import { WorkspaceContextService } from "../../client-workspaces/workspace-context.service";
import { ENTERPRISE_READ_WINDOW, ITradeEnterpriseRepository, SCOPED_RECORD_READ_WINDOW } from "./enterprise-repository";

const now = new Date("2026-12-13T00:00:00.000Z");
const claims = { sub: "member-1", sessionId: "session-1", tokenVersion: 1 };
const request = (): ClientRequest => ({
  client: { id: "member-1", nickname: "Demo" },
  clientClaims: claims,
  correlationId: "cid-1",
} as ClientRequest);

function enterpriseRow(index: number) {
  const id = `enterprise-${String(index).padStart(4, "0")}`;
  return {
    id, projectId: "project-1", workspaceId: `workspace-${String(index).padStart(4, "0")}`,
    code: `E${String(index).padStart(4, "0")}`, name: `Enterprise ${index}`, status: "active", synthetic: true,
    workspace: { id: `workspace-${String(index).padStart(4, "0")}`, name: `Workspace ${index}`, status: "active", deletedAt: null },
  };
}

function recordRow(index: number, enterpriseIndex = 1) {
  const enterpriseId = `enterprise-${String(enterpriseIndex).padStart(4, "0")}`;
  return {
    id: `record-${String(index).padStart(5, "0")}`, projectId: "project-1", enterpriseId,
    kind: "marketing-task", title: `Record ${index}`, sourceRef: `demo:${index}`, sourceKey: `demo:${String(index).padStart(5, "0")}`,
    synthetic: true, status: "active", ownerMemberId: "member-1", assignments: [] as { memberId: string }[],
  };
}

type FixtureOptions = {
  enterprises?: number;
  records?: number;
  denyMembership?: boolean;
};

function fixture(options: FixtureOptions = {}) {
  const enterpriseCount = options.enterprises ?? 2;
  const recordCount = options.records ?? 2;
  let enterpriseTake: number | undefined;
  let recordTake: number | undefined;
  const enterprises = Array.from({ length: enterpriseCount }, (_, index) => enterpriseRow(index + 1));
  const records = Array.from({ length: recordCount }, (_, index) => recordRow(index + 1));
  const prisma = {
    memberUser: {
      findFirst: async () => ({ id: "member-1", nickname: "Demo", emailVerifiedAt: now }),
    },
    clientAuthSession: {
      findFirst: async () => ({ issuedAt: new Date(now.getTime() - 60_000), expiresAt: new Date(now.getTime() + 3_600_000) }),
    },
    projectProfile: {
      findFirst: async () => ({ id: "project-1", name: "AI-iTrade" }),
    },
    iTradeMemberHome: {
      findUnique: async () => ({ homeEnterpriseId: enterprises[0]?.id ?? null }),
    },
    iTradeEnterprise: {
      findMany: async ({ take }: { take: number }) => {
        enterpriseTake = take;
        return enterprises.slice(0, take);
      },
    },
    iTradeScopedRecord: {
      findMany: async ({ take }: { take: number }) => {
        recordTake = take;
        return records.slice(0, take);
      },
    },
    pluginInstallation: {
      findUnique: async () => null,
    },
    auditLog: { create: async () => ({}) },
  };
  const config = new ConfigService({
    namespace: "itrade-test",
    projectId: "ai-itrade",
    environment: "test",
    enabledPlugins: [],
  });
  const resolver = {
    resolve: async (_memberId: string, workspaceId: string) => {
      if (options.denyMembership) throw new ForbiddenException("Workspace access denied");
      return {
        workspaceId,
        workspaceCode: workspaceId,
        workspaceName: workspaceId,
        roleId: "role-1",
        roleCode: "ai-itrade-admin",
        permissions: ["workspace.context.read"],
      };
    },
  };
  const modules = {
    get: (token: unknown) => {
      assert.equal(token, WorkspaceContextService);
      return resolver;
    },
  } as unknown as ModuleRef;
  const repository = new ITradeEnterpriseRepository(
    prisma as unknown as ConstructorParameters<typeof ITradeEnterpriseRepository>[0],
    config,
    modules,
  );
  return {
    repository,
    get enterpriseTake() { return enterpriseTake; },
    get recordTake() { return recordTake; },
  };
}

test("read windows cover at least 280 enterprises and leave record headroom above the old 2500 cap", () => {
  assert.ok(ENTERPRISE_READ_WINDOW >= 280);
  assert.ok(SCOPED_RECORD_READ_WINDOW > 2500);
  assert.equal(ENTERPRISE_READ_WINDOW, 500);
  assert.equal(SCOPED_RECORD_READ_WINDOW, 5000);
});

test("snapshot accepts 101 enterprises that previously exceeded the old window", async () => {
  const f = fixture({ enterprises: 101, records: 10 });
  const snapshot = await f.repository.snapshot(request());
  assert.equal(f.enterpriseTake, ENTERPRISE_READ_WINDOW + 1);
  assert.equal(snapshot.enterprises.length, 101);
  assert.equal(snapshot.memberships.length, 101);
});

test("snapshot accepts 145 enterprises and more than 1000 scoped records without Enterprise read window exceeded", async () => {
  const f = fixture({ enterprises: 145, records: 1001 });
  const snapshot = await f.repository.snapshot(request());
  assert.equal(f.recordTake, SCOPED_RECORD_READ_WINDOW + 1);
  assert.equal(snapshot.enterprises.length, 145);
  assert.equal(snapshot.records.length, 1001);
});

test("snapshot accepts 280 enterprises and more than 2500 scoped records without Enterprise read window exceeded", async () => {
  const f = fixture({ enterprises: 280, records: 2501 });
  const snapshot = await f.repository.snapshot(request());
  assert.equal(f.enterpriseTake, ENTERPRISE_READ_WINDOW + 1);
  assert.equal(f.recordTake, SCOPED_RECORD_READ_WINDOW + 1);
  assert.equal(snapshot.enterprises.length, 280);
  assert.equal(snapshot.memberships.length, 280);
  assert.equal(snapshot.records.length, 2501);
});

test("snapshot still fails closed when enterprise count exceeds the raised window", async () => {
  const f = fixture({ enterprises: ENTERPRISE_READ_WINDOW + 1, records: 1 });
  await assert.rejects(
    () => f.repository.snapshot(request()),
    (error: unknown) => error instanceof ServiceUnavailableException
      && error.message === "Enterprise read window exceeded"
      && error.getStatus() === 503,
  );
});

test("snapshot still fails closed when scoped records exceed the raised window", async () => {
  const f = fixture({ enterprises: 1, records: SCOPED_RECORD_READ_WINDOW + 1 });
  await assert.rejects(
    () => f.repository.snapshot(request()),
    (error: unknown) => error instanceof ServiceUnavailableException
      && error.message === "Enterprise read window exceeded"
      && error.getStatus() === 503,
  );
});

test("snapshot rejects unauthenticated callers before reading enterprise windows", async () => {
  const f = fixture();
  await assert.rejects(
    () => f.repository.snapshot({ clientClaims: null, client: null } as unknown as ClientRequest),
    UnauthorizedException,
  );
});
