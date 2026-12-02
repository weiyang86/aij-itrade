import type { BusinessOverviewPropsV2 } from "../business-overview-extension/types";

/** The host supplies the original V2 transport, authorized directory and record opener. */
export type OperatingWorkspaceProps = BusinessOverviewPropsV2 & Readonly<{
  navigationItems: readonly { id: string; label: string; href: string }[];
  displayName: string;
  onNavigate?: (href: string) => void;
}>;
