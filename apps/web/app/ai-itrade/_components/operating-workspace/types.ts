import type { BusinessOverviewPropsV2 } from "../business-overview-extension/types";
import type { OperatingSummaryApi } from "../operating-cockpit/summary-types";

/** The host supplies the original V2 transport, authorized directory and record opener. */
export type OperatingWorkspaceProps = BusinessOverviewPropsV2 & Readonly<{
  summaryApi?: OperatingSummaryApi;
  navigationItems: readonly { id: string; label: string; href: string }[];
  displayName: string;
  onNavigate?: (href: string) => void;
}>;
