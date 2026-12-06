"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import { localizeMessage } from "../business-overview/ui-text";

import { useEffect, useRef, useState } from "react";
import { Alert, Button } from "antd";
import type { EnterpriseKnowledgeApi, KnowledgeDocumentVersion, KnowledgePage } from "./types";
import styles from "./styles.module.css";

function valid(value: KnowledgeDocumentVersion, id: string, revision?: number) {
  if (!value || value.documentId !== id || !Number.isSafeInteger(value.revision) || value.revision < 1 || (revision !== undefined && value.revision !== revision)
    || typeof value.title !== "string" || typeof value.content !== "string" || !["active", "inactive"].includes(value.status)
    || !Number.isFinite(Date.parse(value.createdAt))) throw Error("Invalid history response");
  return value;
}
/** Read-only original-owner versions. Parent keys this component by live session,
 * enterprise and document; original API fence prevents old identity responses. */
export function KnowledgeDocumentHistory({ api, enterpriseId, documentId }: { api: EnterpriseKnowledgeApi; enterpriseId: string; documentId: string }) {
  const t = useBusinessText(messages);
  const [list, setList] = useState<KnowledgePage<KnowledgeDocumentVersion> | null>(null), [selected, setSelected] = useState<KnowledgeDocumentVersion | null>(null);
  const [pending, setPending] = useState(false), [error, setError] = useState("");
  const ticket = useRef(0), abort = useRef<AbortController | null>(null);
  useEffect(() => () => { ticket.current++; abort.current?.abort(); }, []);
  async function read(page: number, revision?: number) {
    if (pending || !api.versions || !api.version) return;
    const turn = ++ticket.current; abort.current?.abort(); abort.current = new AbortController();
    setPending(true); setError("");
    try {
      if (revision === undefined) {
        const result = await api.versions(enterpriseId, documentId, page, abort.current.signal);
        if (!Array.isArray(result.items) || !Number.isSafeInteger(result.total) || result.total < 0 || result.page !== page || result.pageSize !== 20) throw Error("Invalid history page");
        result.items.forEach(row => valid(row, documentId));
        if (turn === ticket.current) { setList(result); setSelected(null); }
      } else {
        const result = valid(await api.version(enterpriseId, documentId, revision, abort.current.signal), documentId, revision);
        if (turn === ticket.current) setSelected(result);
      }
    } catch {
      if (turn === ticket.current) { setList(null); setSelected(null); setError("历史不可读取，请重新核验当前企业与资料权限。"); }
    } finally { if (turn === ticket.current) setPending(false); }
  }
  if (!api.versions || !api.version) return <p>{t("资料历史接口未接入。")}</p>;
  return <section aria-label={t("资料原文版本")} aria-busy={pending}>
    <h3>{t("保存的原文版本")}</h3><Button disabled={pending} onClick={() => void read(1)}>{t("读取版本历史")}</Button>
    {error && <Alert type="warning" title={localizeMessage(t, error)} />}
    {list && <><ul>{list.items.map(row => <li key={row.revision}>
      <Button disabled={pending} onClick={() => void read(list.page, row.revision)}>{t("查看 v{value0} · {value1}", { value0: row.revision, value1: row.createdAt })}</Button>
    </li>)}</ul><p>{t("共 {value0} 个不可变版本 · 第 {value1} 页", { value0: list.total, value1: list.page })}</p>
      <Button disabled={pending || list.page <= 1} onClick={() => void read(list.page - 1)}>{t("上一页版本")}</Button>
      <Button disabled={pending || list.page * 20 >= list.total} onClick={() => void read(list.page + 1)}>{t("下一页版本")}</Button></>}
    {selected && <article><h4>{t("版本 {value0} · {value1}", { value0: selected.revision, value1: selected.title })}</h4><p>{selected.createdAt} · {selected.status === "active" ? t("有效") : t("停用")}</p>
      <p className={styles.hash}>{t("保存者：{value0}", { value0: selected.actorMemberId })}</p><pre className={styles.text}>{selected.content}</pre></article>}
  </section>;
}
