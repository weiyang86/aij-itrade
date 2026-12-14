import type { ReactNode } from "react";
import type { IndustryCatalogApi } from "../industry-catalog/types";
import type { KnowledgeIndexApi, KnowledgeIndexPermissions } from "../knowledge-index/types";

export type Enterprise = Readonly<{ id: string; name: string }>;
export type RagKnowledgePortalProps = Readonly<{
  enterprise: Enterprise | null;
  /** Opaque host lifecycle key; change on identity, role or scope change. Never pass credentials. */
  sessionKey: string;
  questionView: ReactNode;
  advancedView?: ReactNode;
  /** Root enables only after the system-knowledge API and original owners are wired. */
  systemKnowledgeEnabled?: boolean;
  catalogView: ReactNode;
  indexView: ReactNode;
  onOpenLakehouse?: () => void;
}>;
export type LakehouseWorkspaceProps = Readonly<{
  enterprise: Enterprise | null;
  sessionKey: string;
  catalogApi: IndustryCatalogApi;
  indexApi: KnowledgeIndexApi;
  permissions: KnowledgeIndexPermissions;
  catalogView: ReactNode;
  correctionsView?: ReactNode;
  onOpenRag?: () => void;
  onOpenIndex?: (indexId: string) => void;
}>;
