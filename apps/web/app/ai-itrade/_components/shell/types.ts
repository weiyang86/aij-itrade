import type { ReactNode } from "react";
import type { ITradeNavigationItem, ITradeShellProps } from "@aij/contracts";

/** Enterprise is an explicit business mapping supplied by the host, never a Workspace alias. */
export type ITradeEnterpriseScope = { id: string; name: string };
export type ITradeShellViewProps = ITradeShellProps & {
  children?: ReactNode;
  enterpriseScope?: ITradeEnterpriseScope | null;
  /** IT-124/host owns scope selection, verification and controlled updates. */
  scopeControl?: ReactNode;
  search?: { value: string; onChange: (value: string) => void; onSubmit?: (value: string) => void };
  language?: { value: string; options: readonly { value: string; label: string; mark: string }[]; onChange?: (value: string) => void };
  noticeCount?: number | null;
  onNavigate?: (item: ITradeNavigationItem) => void;
  onOpenNotices?: () => void;
  onSignOut?: () => void;
  onRetry?: () => void;
};
