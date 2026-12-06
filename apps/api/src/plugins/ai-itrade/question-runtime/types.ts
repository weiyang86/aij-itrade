import { QUESTIONS, QUESTION_IDS } from "../business-questions/types";
import type { BusinessScope } from "../business-access/types";
import type { BusinessOverview, MetricId, OverviewItem } from "../business-overview/types";
import type { DecisionId, DecisionSnapshot } from "../business-questions/decision-types";

export const QUESTION_DEFINITIONS = QUESTION_IDS.map(id => ({ id, ...QUESTIONS[id], metrics: QUESTIONS[id].metricIds }));
export type QuestionId = typeof QUESTION_DEFINITIONS[number]["id"];
export type QuestionSnapshot = BusinessOverview & { sources: (OverviewItem & { metricId: MetricId })[]; sourceRecordIds: string[] };
/** Original overview query and original gate transaction only; no separate authorization or metric truth. */
export interface QuestionSnapshotPort {
  read(scope: BusinessScope, questionId: QuestionId): Promise<QuestionSnapshot>;
  assert(scope: BusinessScope, snapshot: QuestionSnapshot): Promise<void>;
  readDecision?(scope: BusinessScope, questionId: DecisionId): Promise<DecisionSnapshot>;
  assertDecision?(scope: BusinessScope, snapshot: DecisionSnapshot): Promise<void>;
}
