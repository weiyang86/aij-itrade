import { ForbiddenException, Injectable } from "@nestjs/common";
import type { BusinessScope } from "../business-access/types";
import { BusinessOverviewService } from "../business-overview/business-overview.service";
import { lockCohort } from "../business-overview/cohort";
import { QUESTION_DEFINITIONS, type QuestionId, type QuestionSnapshot, type QuestionSnapshotPort } from "./types";

@Injectable()
export class ITradeQuestionSnapshotService implements QuestionSnapshotPort {
  constructor(private readonly overview: BusinessOverviewService) {}
  read(scope: BusinessScope, questionId: QuestionId): Promise<QuestionSnapshot> {
    const definition = QUESTION_DEFINITIONS.find(q => q.id === questionId);
    if (!definition || !scope.synthetic) throw new ForbiddenException("Synthetic business questions only");
    return this.overview.questionSnapshotInScope(scope, definition.days, definition.metrics);
  }
  async assert(scope: BusinessScope, snapshot: QuestionSnapshot): Promise<void> {
    if (!snapshot || snapshot.enterpriseId !== scope.enterpriseId || snapshot.synthetic !== scope.synthetic || !scope.synthetic
      || !Array.isArray(snapshot.sourceRecordIds) || snapshot.sourceRecordIds.length > 500
      || new Set(snapshot.sourceRecordIds).size !== snapshot.sourceRecordIds.length
      || snapshot.sourceRecordIds.some(id => typeof id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(id))
      || !Array.isArray(snapshot.sources) || snapshot.sources.length > 10) throw new ForbiddenException("Snapshot source access changed");
    // Original cohort locks identity/parent/assignment in the existing order. Historical
    // facts are not recomputed, but every contributing parent must STILL be visible now.
    const visible = new Set((await lockCohort(scope)).map(row => row.id));
    if (snapshot.sourceRecordIds.some(id => !visible.has(id))
      || snapshot.sources.some(row => !snapshot.sourceRecordIds.includes(row.recordId))) throw new ForbiddenException("Snapshot source access changed");
  }
}
