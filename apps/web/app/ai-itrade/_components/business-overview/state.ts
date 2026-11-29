import { createOverviewController, type OverviewControllerState } from "./controller";
import { safeRecordTarget, validateDetails, validateOverview } from "./model";
import type { BusinessOverviewApi, BusinessOverviewSnapshot, MetricId, OpenOverviewRecord, OverviewDetails, OverviewRecord } from "./types";

export type BusinessOverviewState = OverviewControllerState<MetricId, BusinessOverviewSnapshot, OverviewDetails>;
export function createBusinessOverviewController(options: {
  api: BusinessOverviewApi; enterpriseId: string; synthetic?: boolean;
  onOpenRecord?: (record: OpenOverviewRecord) => void;
}) {
  return createOverviewController<MetricId, OverviewRecord, BusinessOverviewSnapshot, OverviewDetails, OpenOverviewRecord>(options,
    { validateOverview, validateDetails, safeRecordTarget, openTarget: row => ({ kind: row.kind, recordId: row.recordId, id: row.id, href: row.href }) });
}
export type BusinessOverviewController = ReturnType<typeof createBusinessOverviewController>;
