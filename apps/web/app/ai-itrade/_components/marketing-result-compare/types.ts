import type { MarketingGenerationApi, MarketingResultExport } from "../marketing-workbench/marketing-generation-api";

export type MarketingResultCompareProps = {
  api: MarketingGenerationApi;
  sessionKey: string;
  enterprise: { id: string; name: string; canEdit: boolean; canExport: boolean };
  taskId: string | null;
  generationId: string | null;
  currentSourceRevision: number;
  sourceDirty?: boolean;
  sourceBusy?: boolean;
  onExport?: (value: MarketingResultExport) => void | Promise<void>;
};
