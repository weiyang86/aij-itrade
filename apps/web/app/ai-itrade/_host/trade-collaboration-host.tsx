"use client";
import { useBusinessText } from "../_components/business-locale/context";
import { hostMessages } from "./messages";

import { useCallback, useState } from "react";
import { TradeCollaborationPanel } from "../_components/trade-collaboration";
import type { TradeCollaborationProps } from "../_components/trade-collaboration/panel";
import type { TradeDocumentsApi, SavedTradeDocument } from "../_components/trade-workbench/documents-types";
import { CollaborationRecordPicker } from "./collaboration-record-picker";
import styles from "./marketing-collaboration-host.module.css";

type Props = Omit<TradeCollaborationProps, "document" | "enterprise"> & {
  enterprise: NonNullable<TradeCollaborationProps["enterprise"]>; documentsApi: TradeDocumentsApi; initialRecordId?: string;
};
const label = (document: SavedTradeDocument) => `${document.file?.originalName ?? document.draft.documentType} · ${document.id.slice(0, 8)} · v${document.revision}`;
export function TradeCollaborationHost(p: Props) {
  const t = useBusinessText(hostMessages);
  const [recordId, setRecordId] = useState(p.initialRecordId ?? "");
  const load = useCallback((page: number) => p.documentsApi.list(p.enterprise.id, page, 20), [p.documentsApi, p.enterprise.id]);
  return <>
    <header className={styles.intro}><h1>{t("贸易文档协作")}</h1><p>{t("把一份贸易文档分派给当前企业的同事，共同核对内容并保存人工复核版本。只需自己处理时无需分派。")}</p>
      <ol><li><strong>{t("1 选择贸易文档")}</strong><span>{t("选中需要协作处理的单据或合同。")}</span></li><li><strong>{t("2 分派有效成员")}</strong><span>{t("确认同事及本次任务范围。")}</span></li><li><strong>{t("3 协作复核与撤销")}</strong><span>{t("同事在自己的文档列表处理；撤销后重新核验访问资格。")}</span></li></ol>
      <p className={styles.note}>{t("文档分派不会自动授予原附件、审核或导出权限；附件仍按个人文件资格独立验证。")}</p></header>
    <div className={styles.picker}><CollaborationRecordPicker title={t("选择当前企业贸易文档")} selectionLabel={t("选择要协作的贸易文档")} initialRecordId={p.initialRecordId} load={load} label={label} onSelect={setRecordId} /></div>
    <TradeCollaborationPanel {...p} document={recordId ? { recordId } : null} />
  </>;
}
