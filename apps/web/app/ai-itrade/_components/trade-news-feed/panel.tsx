"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import { localizeMessage } from "../business-overview/ui-text";

import { useEffect, useRef, useState } from "react";
import { Alert, Button, Input, Modal } from "antd";
import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import { AiProgress } from "../ai-progress/ai-progress";
import styles from "./styles.module.css";
type Category = "all" | "policy" | "industry" | "market";
const categories: readonly { id: Category; label: string }[] = [{ id: "all", label: "全部资讯" }, { id: "policy", label: "政策与规则" }, { id: "industry", label: "行业与供应链" }, { id: "market", label: "市场动态" }];
type Item = { id: string; title: string; url: string; summary: string; publisher: string; category: Exclude<Category, "all">; publishedAt: string | null; fetchedAt: string; provider: string };
type Page = { items: Item[]; total: number; page: number; pageSize: number; category: Category; classificationVersion: string; categories: { id: Category; label: string; count: number }[];
  settings: { enabled: boolean; intervalMinutes: number; provider: string }; state: { provider: string; status: string; last_success_at: string | null; error_code: string | null } | null };
export function createNewsFeedApi(request: ClientApi, fence: SideEffectFence, onDenied: () => void) {
  async function call<T extends object>(path: string, init?: Parameters<ClientApi>[1]) {
    const ticket = fence.begin();
    try { return fence.issue(await request<T>(path, { ...init, cache: "no-store" }), ticket); }
    catch (e) { fence.issue({}, ticket); if (e && typeof e === "object" && "status" in e && [401,403].includes(Number(e.status))) { fence.invalidate(); onDenied(); } throw e; }
  }
  return {
    list: (enterpriseId: string, query: string, page: number, signal: AbortSignal, category: Category = "all") => call<Page>("/client/plugins/ai-itrade/news-feed?" + new URLSearchParams({ enterpriseId, query, page: String(page), pageSize: "12", category }), { signal }),
    save: (enterpriseId: string, itemId: string, signal: AbortSignal) => call<{ documentId: string; title: string; saved: boolean }>("/client/plugins/ai-itrade/news-feed/materials", { method: "POST", body: JSON.stringify({ enterpriseId, itemId }), signal }),
  };
}
function time(value: string | null) { return value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString("zh-CN", { hour12: false }) : "来源未报告"; }
function categoryLabel(id: string) { return categories.find(c => c.id === id)?.label ?? "贸易资讯"; }
export function TradeNewsFeedPanel({ api, enterpriseId, canSave, onAsk }: { api: ReturnType<typeof createNewsFeedApi>; enterpriseId: string; canSave: boolean; onAsk: () => void }) {
  const t = useBusinessText(messages);
  const [page, setPage] = useState<Page | null>(null), [query, setQuery] = useState(""), [category, setCategory] = useState<Category>("all");
  const [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState(""), [selected, setSelected] = useState<Item | null>(null), [suspended, setSuspended] = useState(false);
  const run = useRef({ epoch: 0, abort: null as AbortController | null });
  async function load(n = 1, selectedCategory = category) {
    const epoch = ++run.current.epoch; run.current.abort?.abort(); const abort = new AbortController(); run.current.abort = abort;
    setBusy(true); setError(""); setSuspended(false);
    try {
      const v = await api.list(enterpriseId, query, n, abort.signal, selectedCategory); if (epoch !== run.current.epoch) return;
      if (!Array.isArray(v.items) || !Number.isSafeInteger(v.total) || v.page !== n || v.pageSize !== 12 || v.category !== selectedCategory || v.classificationVersion !== "news-headline-terms/v1"
        || !Array.isArray(v.categories) || v.categories.length !== 4 || v.categories.some(c => !categories.some(k => k.id === c.id) || !Number.isSafeInteger(c.count) || c.count < 0)
        || v.items.some(i => !/^[a-f0-9]{64}$/.test(i.id) || !/^https?:\/\//.test(i.url) || typeof i.title !== "string" || !["policy", "industry", "market"].includes(i.category))) throw Error(t("资讯格式暂不可用"));
      setPage(v);
    } catch { if (epoch === run.current.epoch) { setPage(null); setError("资讯暂不可用，请稍后刷新；不会自动调用AI。"); } }
    finally { if (epoch === run.current.epoch) setBusy(false); }
  }
  useEffect(() => { let disposed = false; void Promise.resolve().then(() => { if (!disposed) void load(); }); return () => { disposed = true; run.current.epoch++; run.current.abort?.abort(); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const clear = () => { run.current.epoch++; run.current.abort?.abort(); setPage(null); setSelected(null); setNotice(""); setBusy(false); setSuspended(true); }, visibility = () => { if (document.visibilityState !== "visible") clear(); };
    window.addEventListener("blur", clear); document.addEventListener("visibilitychange", visibility);
    return () => { window.removeEventListener("blur", clear); document.removeEventListener("visibilitychange", visibility); };
  }, []);
  function choose(id: Category) { if (!busy) { setCategory(id); setSelected(null); void load(1, id); } }
  async function save() {
    if (!selected || busy || !canSave) return;
    const chosen = selected, epoch = ++run.current.epoch, abort = new AbortController(); run.current.abort?.abort(); run.current.abort = abort; setBusy(true); setError("");
    try { await api.save(enterpriseId, chosen.id, abort.signal); if (epoch === run.current.epoch) { setSelected(null); setNotice("已保存到本人资料。打开知识问答后，使用资讯标题中的关键词提问。"); } }
    catch { if (epoch === run.current.epoch) setError("资料未保存，请确认资料管理及当前企业操作权限后重试。"); }
    finally { if (epoch === run.current.epoch) setBusy(false); }
  }
  return <section className={styles.root} aria-label={t("真实贸易资讯")}>
    <header className={styles.header}><div><span>{t("全球贸易动态")}</span><h1>{t("贸易资讯与咨询")}</h1><p>{t("按主题阅读公开资讯，核对原文，再结合企业资料咨询。")}</p></div><Button type="primary" style={{ color: "#fff" }} onClick={onAsk}>{t("向企业资料提问")}</Button></header>
    <div className={styles.columns}>
      <div className={styles.content}>
        <nav className={styles.tabs} role="tablist" aria-label={t("资讯分类")}>{categories.map((c, i) => <button type="button" key={c.id} role="tab" aria-selected={category === c.id} tabIndex={category === c.id ? 0 : -1} disabled={busy}
          onClick={() => choose(c.id)} onKeyDown={e => { if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) { e.preventDefault(); const n = e.key === "Home" ? 0 : e.key === "End" ? categories.length - 1 : (i + (e.key === "ArrowRight" ? 1 : -1) + categories.length) % categories.length; choose(categories[n].id); (e.currentTarget.parentElement?.children[n] as HTMLButtonElement)?.focus(); } }}>
          {t(c.label)}{page && <span>{page.categories.find(k => k.id === c.id)?.count}</span>}</button>)}</nav>
        <form className={styles.filters} onSubmit={e => { e.preventDefault(); void load(1); }}><Input aria-label={t("筛选资讯")} value={query} maxLength={100} placeholder={t("搜索资讯标题或摘要")} onChange={e => setQuery(e.target.value)} /><Button htmlType="submit" disabled={busy}>{t("查询")}</Button><Button disabled={busy} onClick={() => void load(page?.page ?? 1)}>{t("刷新资讯")}</Button></form>
        {busy && <AiProgress phase={selected ? "saving" : "retrieving"} detail={t("正在读取资讯或保存资料；本操作不调用AI。")} />}
        {error && <Alert type="error" title={localizeMessage(t, error)} />}{suspended && <Button onClick={() => void load()}>{t("继续查看当前企业资讯")}</Button>}
        {notice && <Alert type="success" title={localizeMessage(t, notice)} action={<Button onClick={onAsk}>{t("开始提问")}</Button>} />}
        {page?.state?.status === "failed" && <Alert type="warning" title={t("最近一次更新未完成，仍展示已保存资讯")} description={page.state.error_code === "NEWS_SEARCH_UNAVAILABLE_OR_UNCONFIGURED" ? t("请管理员检查博查凭据与供应商状态。") : t("请稍后刷新或联系管理员检查更新状态。")} />}
        {page && <div className={styles.listHeading}><h2>{t(categoryLabel(category))}</h2><span>{t("共 {value0} 条资讯", { value0: page.total })}</span></div>}
        {page && !page.items.length && <div className={styles.empty}>{t("当前分类暂无匹配资讯。可切换分类、调整关键词，或等待下一次更新。")}</div>}
        <div className={styles.list}>{page?.items.map(i => <article key={i.id}>
          <div className={styles.itemMeta}><span className={styles.category}>{t(categoryLabel(i.category))}</span><span>{i.publisher}</span><time>{t(time(i.publishedAt))}</time></div>
          <h2><button type="button" onClick={() => setSelected(i)} aria-label={t("查看资讯：") + i.title}>{i.title}</button></h2>
          <p>{i.summary || t("该来源未提供摘要，请打开原文。")}</p>
          <footer><small>{t("来源摘要 · 非全文")}</small><div><a href={i.url} target="_blank" rel="noopener noreferrer">{t("查看原文 ↗")}</a><Button size="small" onClick={() => setSelected(i)}>{t("详情与保存")}</Button></div></footer>
        </article>)}</div>
        {page && <nav className={styles.pagination} aria-label={t("资讯分页")}><Button disabled={busy || page.page <= 1} onClick={() => void load(page.page - 1)}>{t("上一页")}</Button><span>{t("第 {value0} 页 · 共 {value1} 条", { value0: page.page, value1: page.total })}</span><Button disabled={busy || page.page * page.pageSize >= page.total} onClick={() => void load(page.page + 1)}>{t("下一页")}</Button></nav>}
      </div>
      <aside className={styles.aside}>
        <section><h2>{t("如何使用资讯")}</h2><ol><li><strong>{t("选择主题，阅读资讯")}</strong><p>{t("从政策、行业和市场分类中寻找相关信息。")}</p></li><li><strong>{t("打开原文，核对依据")}</strong><p>{t("保留来源与日期，重要事项以原发布内容为准。")}</p></li><li><strong>{t("保存资料，再提问")}</strong><p>{t("在详情中保存需要的资讯，使用知识问答结合企业资料分析。")}</p></li></ol></section>
        <section><h2>{t("更新与来源")}</h2><dl><div><dt>{t("当前来源")}</dt><dd>{page ? page.settings.provider === "wto" ? t("WTO news · 官方 RSS") : t("博查网页检索") : t("读取中")}</dd></div><div><dt>{t("更新周期")}</dt><dd>{page ? page.settings.enabled ? t("每 {value0} 分钟", { value0: page.settings.intervalMinutes }) : t("自动更新已关闭") : t("读取中")}</dd></div><div><dt>{t("最近成功")}</dt><dd>{t(time(page?.state?.last_success_at ?? null))}</dd></div></dl><p className={styles.meta}>{t("更新周期由管理员设置。页面刷新读取已保存资讯，不会发起AI生成。")}</p></section>
        <p className={styles.meta}>{t("分类根据标题与摘要词项生成，仅用于浏览。资讯可能延迟，不构成法律、海关或经营结论。")}</p>
      </aside>
    </div>
    <Modal open={!!selected} title={<span style={{ display: "block", paddingInlineEnd: 36, overflowWrap: "anywhere" }}>{selected?.title}</span>} onCancel={() => { if (!busy) setSelected(null); }} footer={null}>
      {selected && <><p>{t(categoryLabel(selected.category))} · {selected.publisher}</p><p>{t("发布时间：{value0}", { value0: t(time(selected.publishedAt)) })}<br />{t("采集时间：{value0}", { value0: t(time(selected.fetchedAt)) })}</p><p className={styles.detailSummary}>{selected.summary || t("该来源未提供摘要。")}</p>
        <p className={styles.meta}>{t("这是来源摘要，非全文。保存后可在本人知识问答中引用，不会自动共享或调用AI。")}</p><div className={styles.detailActions}><a href={selected.url} target="_blank" rel="noopener noreferrer">{t("打开原文 ↗")}</a><Button type="primary" disabled={busy || !canSave} title={canSave ? t("保存原始标题、链接与来源摘要") : t("需资料管理及当前企业操作权限")} loading={busy} onClick={() => void save()}>{t("保存为资料")}</Button></div></>}
    </Modal>
  </section>;
}
