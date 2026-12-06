"use client";
import { useBusinessText } from "../_components/business-locale/context";
import { hostMessages } from "./messages";

import { Alert, Button, Card } from "antd";
import { useEffect, useState } from "react";

type Props<T extends { id: string }> = {
  title: string; initialRecordId?: string; selectionLabel?: string;
  load: (page: number, signal: AbortSignal) => Promise<{ items: readonly T[]; total: number }>;
  label: (item: T) => string; onSelect: (id: string) => void;
};
/** Shared navigation over the original authorized list. Selection is never an ACL. */
export function CollaborationRecordPicker<T extends { id: string }>(p: Props<T>) {
  const t = useBusinessText(hostMessages);
  const [page, setPage] = useState(1), [refresh, setRefresh] = useState(0), [id, setId] = useState(p.initialRecordId ?? "");
  const [result, setResult] = useState<{ items: readonly T[]; total: number } | null>(null);
  const [loading, setLoading] = useState(true), [error, setError] = useState(false);
  const load = p.load;
  useEffect(() => {
    const abort = new AbortController(); let active = true;
    queueMicrotask(() => { if (active) { setResult(null); setLoading(true); setError(false); } });
    void load(page, abort.signal).then(value => { if (active) { setResult(value); setLoading(false); } })
      .catch(() => { if (active) { setError(true); setLoading(false); } });
    return () => { active = false; abort.abort(); };
  }, [load, page, refresh]);
  return <Card title={p.title} size="small">
    <label htmlFor="collaboration-record">{p.selectionLabel ?? t("有权访问的记录")}</label>{" "}
    <select id="collaboration-record" value={id} disabled={loading} style={{ maxWidth: "100%" }} onChange={e => { setId(e.currentTarget.value); p.onSelect(e.currentTarget.value); }}>
      <option value="">{t("请选择记录")}</option>
      {id && !result?.items.some(item => item.id === id) && <option value={id}>{t("链接记录（服务端重新核验）")}</option>}
      {result?.items.map(item => <option key={item.id} value={item.id}>{p.label(item)}</option>)}
    </select>{" "}
    <Button disabled={loading || page <= 1} onClick={() => setPage(value => value - 1)}>{t("上一页")}</Button>{" "}
    <Button disabled={loading || !result || page * 20 >= result.total} onClick={() => setPage(value => value + 1)}>{t("下一页")}</Button>{" "}
    <Button disabled={loading} onClick={() => setRefresh(value => value + 1)}>{t("刷新记录")}</Button>
    {loading && <p role="status">{t("正在读取当前授权记录…")}</p>}
    {error && <Alert role="alert" type="error" title={t("记录列表暂时无法读取，请重试。协作操作仍由服务端逐次核验。")} />}
    {result && <p>{t("第 {page} 页 · 当前授权范围共 {total} 条", { page, total: result.total })}</p>}
  </Card>;
}
