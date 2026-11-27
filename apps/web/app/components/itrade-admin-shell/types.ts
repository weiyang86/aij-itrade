import type { ReactNode } from "react";

export type ShellMenuNode = {
  id: string;
  title: string;
  path: string | null;
  children: ShellMenuNode[];
};

export type ITradeAdminFrameProps = {
  menus: ShellMenuNode[];
  pathname: string;
  identityLabel?: string;
  children: ReactNode;
  onLogout: () => void | Promise<void>;
  logoutDisabled?: boolean;
  logoutPending?: boolean;
  footerNote?: string;
  sectionTitle?: string;
};
