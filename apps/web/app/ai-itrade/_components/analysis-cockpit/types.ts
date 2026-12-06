import type { ReactNode } from "react";
import type { BusinessOverviewPropsV2 } from "../business-overview-extension/types";
import type { DecisionApi, DecisionPermissions, DecisionWord } from "../analysis-reports/types";

export type { DecisionApi, DecisionWord, DecisionPermissions } from "../analysis-reports/types";

/** The host supplies the original authenticated V2 API and question owner. */
export type AnalysisCockpitProps = BusinessOverviewPropsV2 & {
  questions: ReactNode;
  onOpenRag?: () => void;
  onOpenLakehouse?: () => void;
  decisions?: DecisionApi;
  decisionPermissions?: DecisionPermissions;
  onDecisionDownload?: (file: DecisionWord) => void;
};
