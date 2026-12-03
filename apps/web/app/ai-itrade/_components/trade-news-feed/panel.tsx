"use client";
import { useEffect, useRef, useState } from "react";
import { Alert, Button, Input, Modal } from "antd";
import type { ClientApi } from "@aij/sdk";
import type { SideEffectFence } from "../../_host/side-effect-fence";
import { AiProgress } from "../ai-progress/ai-progress";
import styles from "./styles.module.css";
type Item = { id: string; title: string; url: string; summary: string; publisher: string; publishedAt: string | null; fetchedAt: string; provider: string };
type Page = { items: Item[]; total: number; page: number; pageSize: number; settings: { enabled: boolean; intervalMinutes: number; provider: string }; state: { provider: string; status: string; last_success_at: string | null; error_code: string | null } | null };
export function createNewsFeedApi(request: ClientApi, fence: SideEffectFence, onDenied: () => void) {
  async function call<T extends object>(path: string, init?: Parameters<ClientApi>[1]) {
    const ticket = fence.begin();
    try { return fence.issue(await request<T>(path, { ...init, cache: 'no-store' }), ticket); }
    catch (e) { fence.issue({}, ticket); if (e && typeof e === 'object' && 'status' in e && [401,403].includes(Number(e.status))) { fence.invalidate(); onDenied(); } throw e; }
  }
  return { list: (enterpriseId: string, query: string, page: number, signal: AbortSignal) => call<Page>('/client/plugins/ai-itrade/news-feed?' + new URLSearchParams({ enterpriseId, query, page: String(page), pageSize: '12' }), { signal }),
    save: (enterpriseId: string, itemId: string, signal: AbortSignal) => call<{ documentId: string; title: string; saved: boolean }>('/client/plugins/ai-itrade/news-feed/materials', { method: 'POST', body: JSON.stringify({ enterpriseId, itemId }), signal }) };
}
function time(value: string | null) { return value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '来源未报告'; }
export function TradeNewsFeedPanel({ api, enterpriseId, canSave, onAsk }: { api: ReturnType<typeof createNewsFeedApi>; enterpriseId: string; canSave: boolean; onAsk: () => void }) {
  const [page, setPage] = useState<Page | null>(null), [query, setQuery] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState(''), [selected, setSelected] = useState<Item | null>(null), [suspended, setSuspended] = useState(false);
  const run = useRef({ epoch: 0, abort: null as AbortController | null });
  async function load(n = 1) {
    const epoch = ++run.current.epoch; run.current.abort?.abort(); const abort = new AbortController(); run.current.abort = abort;
    setBusy(true); setError(''); setSuspended(false);
    try { const v = await api.list(enterpriseId, query, n, abort.signal); if (epoch !== run.current.epoch) return;
      if (!Array.isArray(v.items) || !Number.isSafeInteger(v.total) || v.page !== n || v.pageSize !== 12 || v.items.some(i => !/^[a-f0-9]{64}$/.test(i.id) || !/^https?:\/\//.test(i.url) || typeof i.title !== 'string')) throw Error('资讯格式暂不可用'); setPage(v);
    } catch { if (epoch === run.current.epoch) { setPage(null); setError('资讯暂不可用，请稍后刷新；不会自动调用AI。'); } }
    finally { if (epoch === run.current.epoch) setBusy(false); }
  }
  useEffect(() => { let disposed = false; void Promise.resolve().then(() => { if (!disposed) void load(); }); return () => { disposed = true; run.current.epoch++; run.current.abort?.abort(); }; /* identity-keyed by host */ }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const clear = () => { run.current.epoch++; run.current.abort?.abort(); setPage(null); setSelected(null); setNotice(''); setBusy(false); setSuspended(true); }, visibility = () => { if (document.visibilityState !== 'visible') clear(); };
    window.addEventListener('blur', clear); document.addEventListener('visibilitychange', visibility);
    return () => { window.removeEventListener('blur', clear); document.removeEventListener('visibilitychange', visibility); };
  }, []);
  async function save() {
    if (!selected || busy || !canSave) return;
    const chosen = selected, epoch = ++run.current.epoch, abort = new AbortController(); run.current.abort?.abort(); run.current.abort = abort; setBusy(true); setError('');
    try { await api.save(enterpriseId, chosen.id, abort.signal); if (epoch === run.current.epoch) { setSelected(null); setNotice('已保存到本人资料。打开知识问答后，使用资讯标题中的关键词提问。'); } }
    catch { if (epoch === run.current.epoch) setError('资料未保存，请确认资料管理及当前企业操作权限后重试。'); }
    finally { if (epoch === run.current.epoch) setBusy(false); }
  }
  return <section className={styles.root} aria-label="真实贸易资讯"><header className={styles.header}><div><span>全球贸易动态</span><h1>贸易资讯与咨询</h1><p>查看公开来源，保存需要的资讯，再结合企业资料提问。</p></div><Button onClick={onAsk}>打开知识问答</Button></header>
    <form className={styles.filters} onSubmit={e => { e.preventDefault(); void load(1); }}><Input aria-label="筛选资讯" value={query} maxLength={100} placeholder="按标题或摘要筛选" onChange={e => setQuery(e.target.value)} /><Button htmlType="submit" disabled={busy}>查询资讯</Button><Button disabled={busy} onClick={() => void load(page?.page ?? 1)}>刷新资讯</Button></form>
    {page && <p className={styles.meta}>{page.settings.provider === 'wto' ? 'WTO news · 官方 RSS' : '博查网页检索'} · {page.settings.enabled ? `每 ${page.settings.intervalMinutes} 分钟更新` : '自动更新已关闭'} · 最近采集来源 {page.state?.provider === 'wto' ? 'WTO news' : page.state?.provider === 'bocha' ? '博查' : '尚无'} · 上次成功 {time(page.state?.last_success_at ?? null)}</p>}
    {busy && <AiProgress phase={selected ? 'saving' : 'retrieving'} detail="正在读取资讯或保存资料；本操作不调用AI。" />}
    {error && <Alert type="error" title={error} />}{suspended && <Button onClick={() => void load()}>继续查看当前企业资讯</Button>}
    {notice && <Alert type="success" title={notice} action={<Button onClick={onAsk}>开始提问</Button>} />}
    {page?.state?.status === 'failed' && <Alert type="warning" title="最近一次采集未完成，仍展示已保存资讯" description={page.state.error_code === 'NEWS_SEARCH_UNAVAILABLE_OR_UNCONFIGURED' ? '请管理员检查博查密钥引用、供应商状态及配置。' : '请稍后重试或由管理员检查采集状态。'} />}
    {page && !page.items.length && <div className={styles.empty}>当前没有匹配资讯。首次采集尚未完成时，可请管理员在插件设置中查看状态。</div>}
    <div className={styles.grid}>{page?.items.map(i => <article key={i.id}><div className={styles.source}>{i.publisher}<small>{time(i.publishedAt)}</small></div><h2>{i.title}</h2><p>{i.summary || '该来源未提供摘要，请打开原文。'}</p><small>采集于 {time(i.fetchedAt)} · 来源摘要，非全文</small><footer><a href={i.url} target="_blank" rel="noopener noreferrer">查看原文 ↗</a><Button disabled={busy || !canSave} title={canSave ? '保存资讯快照后，可在企业资料问答中引用' : '需本人资料管理和企业操作权限'} onClick={() => setSelected(i)}>保存为资料</Button></footer></article>)}</div>
    {page && <nav className={styles.pagination} aria-label="资讯分页"><Button disabled={busy || page.page <= 1} onClick={() => void load(page.page - 1)}>上一页</Button><span>第 {page.page} 页 · 共 {page.total} 条</span><Button disabled={busy || page.page * page.pageSize >= page.total} onClick={() => void load(page.page + 1)}>下一页</Button></nav>}
    <p className={styles.meta}>资讯按来源提供的时间展示，可能存在延迟。政策与市场信息请核对原文，不构成法律、海关或经营结论。WTO news 来源署名保留。</p>
    <Modal open={!!selected} title="保存资讯为本人资料" onCancel={() => { if (!busy) setSelected(null); }} onOk={() => void save()} confirmLoading={busy} okText="确认保存" cancelText="取消"><p>{selected?.title}</p><p>保存当前标题、来源链接和摘要，形成可追溯资料。不会自动调用AI或发布给其他成员。</p></Modal>
  </section>;
}
