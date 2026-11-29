import assert from "node:assert/strict";
import test from "node:test";
import { BadRequestException } from "@nestjs/common";
import { BusinessOverviewController, selectOverviewVersion } from "./business-overview.controller";
import type { BusinessOverviewService } from "./business-overview/business-overview.service";
import type { ClientRequest } from "../../client-auth/client-auth.security";

test("overview version selector preserves v1 and rejects malformed or unsupported selectors", () => {
  const original = { enterpriseId: "enterprise-A", days: "7" };
  assert.equal(selectOverviewVersion(original).query, original);
  assert.deepEqual(selectOverviewVersion({ ...original, v: "2" }), { v2: true, query: original });
  for (const v of ["1", "3", "", 2, ["2"], ["2", "2"], null, undefined]) {
    assert.throws(() => selectOverviewVersion({ ...original, v }), BadRequestException);
  }
});

test("original routes dispatch both versions and leave unknown business inputs for strict service validation", () => {
  const calls: unknown[][] = [];
  const service = Object.fromEntries(["overview", "overviewV2", "details", "detailsV2"].map(method =>
    [method, (...args: unknown[]) => { calls.push([method, ...args]); return method; }])) as unknown as BusinessOverviewService;
  const controller = new BusinessOverviewController(service), request = {} as ClientRequest;
  assert.equal(controller.overview(request, { enterpriseId: "A" }), "overview");
  assert.equal(controller.overview(request, { enterpriseId: "A", extra: "reject-in-service", v: "2" }), "overviewV2");
  assert.equal(controller.details(request, "marketing-tasks", { enterpriseId: "A" }), "details");
  assert.equal(controller.details(request, "lead-records", { enterpriseId: "A", v: "2" }), "detailsV2");
  assert.deepEqual(calls[1], ["overviewV2", request, { enterpriseId: "A", extra: "reject-in-service" }]);
  assert.deepEqual(calls[3], ["detailsV2", request, "lead-records", { enterpriseId: "A" }]);
});
