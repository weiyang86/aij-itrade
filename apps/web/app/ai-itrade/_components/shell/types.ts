import type { ReactNode } from "react";
import type { ITradeNavigationItem, ITradeShellProps } from "@aij/contracts";
import type { PreferenceLanguage } from "../personal-preferences/types";

/** Enterprise is an explicit business mapping supplied by the host, never a Workspace alias. */
export type ITradeEnterpriseScope = { id: string; name: string };
export type ITradeShellViewProps = ITradeShellProps & {
  children?: ReactNode;
  locale?: PreferenceLanguage;
  portalDisplayName?: string;
  /** Display-only surface; never changes permissions or context. */
  theme?: "standard" | "lakehouse" | "analysis" | "dashboard";
  fillViewport?: boolean;
  /** Display-only filter over original authorized navigation; never changes route admission. */
  hiddenNavigationIds?: readonly string[];
  enterpriseScope?: ITradeEnterpriseScope | null;
  /** IT-124/host owns scope selection, verification and controlled updates. */
  scopeControl?: ReactNode;
  search?: { value: string; onChange: (value: string) => void; onSubmit?: (value: string) => void };
  language?: { value: string; options: readonly { value: string; label: string; mark: string }[]; onChange?: (value: string) => void };
  noticeCount?: number | null;
  onNavigate?: (item: ITradeNavigationItem) => void;
  onOpenNotices?: () => void;
  /** Reuses the single persistent personal-settings form and its CAS conflict flow. */
  onOpenLanguageSettings?: () => void;
  onSignOut?: () => void;
  onRetry?: () => void;
};
