import type { SavedTradeDocument, SavedTradeVersion } from "../trade-workbench/documents-types";

/** Versions must come from the host's authorized history read for current.id.
 * SavedTradeVersion has no record/enterprise ID; this component cannot establish ownership. */
export type TradeVersionCompareProps = {
  enterpriseId: string;
  sessionKey: string;
  current: SavedTradeDocument | null;
  versions: readonly SavedTradeVersion[];
  permissions: { view: boolean; operate: boolean };
  busy: boolean;
  dirty: boolean;
  conflict: boolean;
  /** Delegate to the existing session.restore. No save, file or model side effect. */
  onLoadDraft: (version: SavedTradeVersion) => boolean;
};
