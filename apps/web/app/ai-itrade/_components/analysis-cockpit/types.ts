import type { ReactNode } from "react";
import type { BusinessOverviewPropsV2 } from "../business-overview-extension/types";

/** The host supplies the original authenticated V2 API and question owner. */
export type AnalysisCockpitProps = BusinessOverviewPropsV2 & {
  questions: ReactNode;
  onOpenRag?: () => void;
  onOpenLakehouse?: () => void;
};
