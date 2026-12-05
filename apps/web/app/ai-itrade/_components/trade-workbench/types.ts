import type { ReactNode } from "react";

export type TradeStep = 1 | 2 | 3 | 4 | 5;
export type TradePanelActivity = { dirty: boolean; busy: boolean; uncertain?: boolean };
export type TradeDocumentType = "contract" | "invoice" | "packing-list" | "customs" | "other";
export type TradeField = {
  id: string;
  label: string;
  value: string;
  provenance: "manual" | "provided";
  /** Required by the host for supplied fields; never inferred by this component. */
  sourceLabel?: string;
};
export type TradeDraft = { documentType: TradeDocumentType; text: string; fields: readonly TradeField[] };
export type TradeDocument = {
  id: string;
  name: string;
  sizeLabel?: string;
  /** Host-provided original text only. File bytes are never read here. */
  draft: TradeDraft;
};
export type TradeResults = {
  inputMode: "document" | "text";
  /** Document ID, or "text" for pasted text. Must match the active source. */
  sourceId: string;
  /** Must equal the current draft text; edited text invalidates old results. */
  sourceText: string;
  documentType: TradeDocumentType;
  fieldsSnapshot: readonly TradeField[];
  sourceLabel: string;
  summary?: string;
  businessAnalysis?: string;
  risks?: readonly { id: string; title: string; detail: string; level: string; sourceLabel: string }[];
};
export type TradeWorkbenchValue = {
  step: TradeStep;
  inputMode: "document" | "text";
  selectedDocumentId: string | null;
  documents: readonly TradeDocument[];
  textDraft: TradeDraft;
  resultTab: "fields" | "summary" | "original";
};
export type TradeFileRejection = { name: string; reason: string };
export type TradeWorkbenchProps = {
  value: TradeWorkbenchValue;
  onChange?: (next: TradeWorkbenchValue) => void;
  /** Selection only; the host owns IDs, draft creation, permissions and upload. */
  onFilesSelected?: (files: readonly File[]) => void;
  onFilesRejected?: (rejections: readonly TradeFileRejection[]) => void;
  fileRejections?: readonly TradeFileRejection[];
  results?: TradeResults | null;
  status?: { kind: "ready" | "loading" | "error"; message?: string };
  readOnly?: boolean;
  onRetry?: () => void;
  /** Persistence host only: the source/association is immutable after upload or create. */
  sourceLocked?: boolean;
  /** The persistent host renders its original, authorized recognition panel below this editor. */
  recognitionAvailable?: boolean;
  /** Presentation navigation only; persistence hosts must not mark browsing as a draft edit. */
  onBrowse?: (next: TradeWorkbenchValue) => void;
  /** Existing owner panels stay mounted while their stage is hidden. No I/O is owned here. */
  workflow?: {
    importTools?: ReactNode;
    uploadProgress?: ReactNode;
    review?: ReactNode;
    versions?: ReactNode;
    analysis?: ReactNode;
    reports?: ReactNode;
    sourceActions?: ReactNode;
    sourceStatus?: ReactNode;
    primaryAction?: ReactNode;
    nextAction?: string;
    onNext?: () => void;
    nextLabel?: string;
    nextDisabled?: boolean;
    nextReason?: string;
  };
  persistence?: { state: "new" | "dirty" | "saving" | "saved"; revision?: number; onSave?: () => void };
};
