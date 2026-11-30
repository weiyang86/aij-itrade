"use client";

import { useCallback, useState } from "react";
import { TradeCollaborationPanel } from "../_components/trade-collaboration";
import type { TradeCollaborationProps } from "../_components/trade-collaboration/panel";
import type { TradeDocumentsApi, SavedTradeDocument } from "../_components/trade-workbench/documents-types";
import { CollaborationRecordPicker } from "./collaboration-record-picker";

type Props = Omit<TradeCollaborationProps, "document" | "enterprise"> & {
  enterprise: NonNullable<TradeCollaborationProps["enterprise"]>; documentsApi: TradeDocumentsApi; initialRecordId?: string;
};
const label = (document: SavedTradeDocument) => `${document.file?.originalName ?? document.draft.documentType} · ${document.id.slice(0, 8)} · v${document.revision}`;
export function TradeCollaborationHost(p: Props) {
  const [recordId, setRecordId] = useState(p.initialRecordId ?? "");
  const load = useCallback((page: number) => p.documentsApi.list(p.enterprise.id, page, 20), [p.documentsApi, p.enterprise.id]);
  return <>
    <CollaborationRecordPicker title="选择当前企业贸易文档" initialRecordId={p.initialRecordId} load={load} label={label} onSelect={setRecordId} />
    <TradeCollaborationPanel {...p} document={recordId ? { recordId } : null} />
  </>;
}
