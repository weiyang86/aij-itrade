import "reflect-metadata";
import assert from "node:assert/strict";
import test from "node:test";
import { ForbiddenException, HttpException } from "@nestjs/common";
import type { ClientRequest } from "../../../client-auth/client-auth.security";
import type { BusinessAccessPort } from "../business-access/types";
import { LakehouseGovernanceService } from "./lakehouse-governance.service";
import { exerciseScope, governanceFixture, mutationInput } from "./test-fixture";

/** Nest adapter tests only. Original Gate's real authorization/session/SQL tests remain root-owned. */
function adapterFixture() {
  const f = governanceFixture(), c = exerciseScope(), selections: { action: string; event: string }[] = [];
  let denied = false, mismatched = false;
  const access: BusinessAccessPort = { async run(_request, action, selection, operation) {
    selections.push({ action, event: selection.event });
    if (denied) throw new ForbiddenException();
    return f.transaction(() => operation(mismatched ? { ...c, memberId: "member-B" } : c));
  } };
  const request = { client: { id: "member-A", email: "member@example.invalid", nickname: "合成测试" },
    clientClaims: { sub: "member-A", sessionId: "session-A", tokenVersion: 1 } } as unknown as ClientRequest;
  return { ...f, service: new LakehouseGovernanceService(access, f.repository), c, request, selections,
    deny() { denied = true; }, mismatch() { mismatched = true; } };
}
const status = (code: number) => (error: unknown) => error instanceof HttpException && error.getStatus() === code;
test("Nest delegates every operation to the original Gate with the frozen enterprise-knowledge event", async () => {
  const f = adapterFixture(), q = { enterpriseId: "enterprise-A" };
  await f.service.view(f.request, q);
  await f.service.check(f.request, mutationInput());
  await f.service.repair(f.request, "source", mutationInput(1, "repair-source"));
  await f.service.export(f.request, q);
  assert.deepEqual(f.selections, [
    { action: "view", event: "enterprise-knowledge.governance-view" },
    { action: "operate", event: "enterprise-knowledge.governance-operate" },
    { action: "operate", event: "enterprise-knowledge.governance-operate" },
    { action: "export", event: "enterprise-knowledge.governance-export" },
  ]);
  await assert.rejects(f.service.check(f.request, mutationInput(0, "stale")), status(409));
  await assert.rejects(f.service.check(f.request, { ...mutationInput(), author: "injected" }), status(400));
});
test("Nest never bypasses denied Gate for a user, and rejects a mismatched trusted scope before any store call", async () => {
  const f = adapterFixture(); f.deny();
  await assert.rejects(f.service.view(f.request, { enterpriseId: "enterprise-A" }), status(403));
  assert.equal(f.calls.length, 0);
  const g = adapterFixture(); g.mismatch();
  await assert.rejects(g.service.check(g.request, mutationInput()), status(503)); assert.equal(g.calls.length, 0);
  await assert.rejects(g.service.view({} as ClientRequest, { enterpriseId: "enterprise-A" }), status(401));
});
