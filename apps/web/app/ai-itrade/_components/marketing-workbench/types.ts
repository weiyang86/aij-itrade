import type { ReactNode } from "react";
export type MarketingStep = 1 | 2 | 3 | 4;
export type MarketingOutputMode = "content" | "landing-page";
export type MarketingChannel = "wechat" | "x" | "youtube" | "bilibili";
export type MarketingBrief = Readonly<{
  version: "marketing-brief/v1";
  audience: string;
  sellingPoints: string;
  channels: readonly MarketingChannel[];
  conversation: readonly Readonly<{ field: "audience" | "sellingPoints" | "channels" | "outputMode"; text: string }>[];
}>;

/** Already authorized by the host; these props never grant server permissions. */
export type MarketingEnterprise = Readonly<{
  id: string;
  name: string;
  canEdit: boolean;
}>;

export type MarketingDraft = Readonly<{
  enterpriseId: string;
  product: string;
  markets: readonly string[];
  countries: readonly string[];
  languages: readonly string[];
  goal: string;
  outputMode?: MarketingOutputMode;
  brief?: MarketingBrief;
}>;

export type MarketingVersion = Readonly<{
  id: string;
  number: number;
  kind: "plan" | "content";
  createdAt: string;
  title: string;
  body: string;
  input: MarketingDraft;
}>;

export type MarketingTask = Readonly<{
  id: string;
  enterpriseId: string;
  versions: readonly MarketingVersion[];
}>;

export type MarketingWorkbenchProps = {
  enterprises: readonly MarketingEnterprise[];
  status: "ready" | "loading" | "error";
  errorMessage?: string;
  readOnly?: boolean;
  draft: MarketingDraft;
  step: MarketingStep;
  task?: MarketingTask | null;
  selectedVersionId: string | null;
  onDraftChange?: (draft: MarketingDraft) => void;
  onStepChange?: (step: MarketingStep) => void;
  onVersionChange?: (versionId: string) => void;
  onRetry?: () => void;
  /** Present only for the real persistence host; plan/content generation stays disabled. */
  persistence?: { saving: boolean; revision?: number; onSave: () => void };
  copyGenerationAvailable?: boolean;
  /** Real sourced-plan owner supplied by the task host; no model call on navigation. */
  planStage?: ReactNode;
  /** Local navigation exposes the next global step only after the plan review tab. */
  planReviewActive?: boolean;
  journey?: ReactNode;
  stepStatuses?: readonly string[];
  onOpenPlan?: () => void;
  contentStage?: ReactNode;
  onOpenContent?: () => void;
  /** Host explains the exact current controller precondition; never grants an action. */
  actionReasons?: { plan?: string; content?: string; save?: string };
  /** Original authenticated campaign/review/publication/leads owner, supplied by the host. */
  publicationStage?: ReactNode;
};
