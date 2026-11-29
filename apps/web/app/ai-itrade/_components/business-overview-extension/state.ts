import { createOverviewController } from "../business-overview/controller";
import { safeRecordTargetV2, validateDetailsV2, validateOverviewV2 } from "./model";
import type { BusinessOverviewPropsV2, BusinessOverviewSnapshotV2, MetricIdV2, OpenOverviewRecordV2, OverviewDetailsV2, OverviewRecordV2 } from "./types";

export function createBusinessOverviewControllerV2(options: Pick<BusinessOverviewPropsV2, "api" | "onOpenRecord"> & { enterpriseId: string; synthetic?: boolean }) {
  return createOverviewController<MetricIdV2, OverviewRecordV2, BusinessOverviewSnapshotV2, OverviewDetailsV2, OpenOverviewRecordV2>(options,
    { validateOverview: validateOverviewV2, validateDetails: validateDetailsV2, safeRecordTarget: safeRecordTargetV2,
      openTarget: row => row.kind === "publication" || row.kind === "lead"
        ? { kind: row.kind, recordId: row.recordId, id: row.id, href: row.href, campaignId: row.campaignId, publicationId: row.publicationId }
        : { kind: row.kind, recordId: row.recordId, id: row.id, href: row.href } });
}
export type BusinessOverviewControllerV2 = ReturnType<typeof createBusinessOverviewControllerV2>;
