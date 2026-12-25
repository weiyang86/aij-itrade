"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Batch, BatchSummary, Industry, IndustryCatalogApi, Source, Theme } from "../industry-catalog/types";
import { useBusinessText, useBusinessLocale } from "../business-locale/context";
import { industryCatalogMessages as catalogMessages } from "../industry-catalog/messages";
import type { BusinessMessages } from "../business-locale/text";
import { ShellIcon } from "../shell/Icon";
import { RetainedTabs } from "../knowledge-portal/retained-tabs";
import s from "./styles.module.css";

const industries = [
  { id: "sample-industry-1", name: "新能源与便携储能", product: "P500 · 512Wh / 500W" },
  { id: "sample-industry-2", name: "3C 消费电子", product: "H30 · 30W" },
  { id: "sample-industry-3", name: "汽车零配件", product: "F12" },
] as const;
const themes = { compliance: "合规核对", "overseas-market": "海外市场", "trade-operations": "贸易运营" } as const;
const messages: BusinessMessages = { ...catalogMessages,
  "行业数据库概览": ["Industry database overview", "Ikhtisar basis data industri", "ภาพรวมฐานข้อมูลอุตสาหกรรม", "Tổng quan cơ sở dữ liệu ngành"],
  "导入批次": ["Import batches", "Batch impor", "ชุดนำเข้า", "Lô nhập"],
  "最近批次": ["Latest batch", "Batch terbaru", "ชุดล่าสุด", "Lô gần nhất"],
  "暂无导入记录": ["No imports yet", "Belum ada impor", "ยังไม่มีการนำเข้า", "Chưa có lô nhập"],
  "读取失败，点击重试": ["Unavailable, click to retry", "Gagal memuat, klik untuk mencoba lagi", "โหลดไม่สำเร็จ คลิกเพื่อลองอีกครั้ง", "Tải thất bại, nhấn để thử lại"],
  "合规核对": ["Compliance review", "Tinjauan kepatuhan", "ตรวจสอบข้อกำหนด", "Đối chiếu tuân thủ"],
  "贸易运营": ["Trade operations", "Operasi perdagangan", "การดำเนินงานการค้า", "Hoạt động thương mại"],
  "行业数据库": ["Industry databases", "Basis data industri", "ฐานข้อมูลอุตสาหกรรม", "Cơ sở dữ liệu ngành"],
  "数据湖仓": ["Data lakehouse", "Lakehouse data", "เลคเฮาส์ข้อมูล", "Kho dữ liệu lakehouse"],
  "数据治理与字段关系": ["Data governance and field relationships", "Tata kelola data dan hubungan kolom", "การกำกับข้อมูลและความสัมพันธ์ฟิลด์", "Quản trị dữ liệu và quan hệ trường"],
  "按行业查资料，再查看入库记录与保存原文。": ["Choose an industry to browse imported records and saved sources.", "Pilih industri untuk melihat catatan impor dan sumber tersimpan.", "เลือกอุตสาหกรรมเพื่อดูรายการนำเข้าและเอกสารที่บันทึก", "Chọn ngành để xem bản ghi nhập và nguồn đã lưu."],
  "已入库批次": ["Imported batches", "Batch diimpor", "ชุดข้อมูลที่นำเข้า", "Lô đã nhập"],
  "读取中…": ["Loading…", "Memuat…", "กำลังโหลด…", "Đang tải…"],
  "全部主题": ["All topics", "Semua topik", "ทุกหัวข้อ", "Tất cả chủ đề"],
  "刷新行业资料": ["Refresh industry records", "Muat ulang data industri", "รีเฟรชข้อมูลอุตสาหกรรม", "Làm mới dữ liệu ngành"],
  "查看保存原文": ["View saved source", "Lihat sumber tersimpan", "ดูต้นฉบับที่บันทึก", "Xem nguồn đã lưu"],
  "收起原文": ["Close source", "Tutup sumber", "ปิดต้นฉบับ", "Đóng nguồn"],
  "此行业暂无已入库资料，可在治理批次中导入。": ["No imported records for this industry. Import through governance batches.", "Belum ada data impor. Impor melalui batch tata kelola.", "ยังไม่มีข้อมูลนำเข้า นำเข้าผ่านชุดการกำกับข้อมูล", "Chưa có dữ liệu nhập. Nhập qua lô quản trị."],
  "无法读取行业资料，请重试并核对当前权限。": ["Cannot read industry records. Retry and check access.", "Tidak dapat membaca data industri. Coba lagi dan periksa akses.", "อ่านข้อมูลไม่ได้ โปรดลองใหม่และตรวจสอบสิทธิ์", "Không đọc được dữ liệu ngành. Thử lại và kiểm tra quyền."],
  "当前没有行业资料查看权限。": ["You do not have access to industry records.", "Anda tidak memiliki akses data industri.", "คุณไม่มีสิทธิ์ดูข้อมูลอุตสาหกรรม", "Bạn không có quyền xem dữ liệu ngành."],
  "资料版本": ["Source version", "Versi sumber", "รุ่นเอกสาร", "Phiên bản nguồn"],
  "入库时间": ["Imported at", "Waktu impor", "เวลานำเข้า", "Thời gian nhập"],
  "批次与原文均按当前企业授权读取。": ["Batches and sources use current enterprise access.", "Batch dan sumber mengikuti akses perusahaan saat ini.", "ชุดข้อมูลและต้นฉบับเป็นไปตามสิทธิ์องค์กรปัจจุบัน", "Lô và nguồn tuân theo quyền doanh nghiệp hiện tại."],
};
type Props = { api: IndustryCatalogApi; enterpriseId: string; sessionKey: string; enabled: boolean; allowed: boolean };
type Page = { items: readonly BatchSummary[]; page: number; total: number };
type LakehouseProps = Props & { renderGovernance: (overview?: ReactNode) => ReactNode };
type FirstPages = Partial<Record<Industry, Page | null>>;
const blankPage: Page = { items: [], page: 1, total: 0 };

export function IndustryLakehouse(props: LakehouseProps) {
  // Remount on tenant, session and permission changes, including retained tabs and in-flight source reads.
  return <Session key={JSON.stringify([props.enterpriseId, props.sessionKey, props.enabled, props.allowed])} {...props} />;
}

function IndustryOverview({ pages, loading, onRefresh, onSelect }: {
  pages: FirstPages; loading: boolean; onRefresh: () => void; onSelect: (id: Industry) => void;
}) {
  const t = useBusinessText(messages);
  const locale = useBusinessLocale();
  const date = new Intl.DateTimeFormat(locale === "zh" ? "zh-CN" : locale, {
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  });
  return <section className={s.overview} aria-label={t("行业数据库概览")} aria-busy={loading}>
    <header className={s.overviewHeading}>
      <h2><ShellIcon name="database" />{t("行业数据库")}</h2>
      <button type="button" onClick={onRefresh} disabled={loading}>{loading ? t("读取中…") : t("刷新行业资料")}</button>
    </header>
    <div className={s.industryLinks}>
      {industries.map(item => {
        const page = pages[item.id];
        const latest = page?.items[0];
        return <button type="button" key={item.id} className={s.industryLink} onClick={() => onSelect(item.id)} disabled={loading}>
          <span className={s.industryTitle}><span className={s.marker} aria-hidden="true" />{t(item.name)}</span>
          <span className={s.volume}><strong>{page?.total ?? "—"}</strong>{t("导入批次")}<span className={s.arrow} aria-hidden="true">→</span></span>
          <span className={s.recency}>{loading ? t("读取中…") : !page ? t("读取失败，点击重试") : latest
            ? <>{t("最近批次")} · {t(themes[latest.theme])}<span aria-hidden="true"> · </span><time dateTime={latest.createdAt}>{date.format(new Date(latest.createdAt))}</time></>
            : t("暂无导入记录")}</span>
        </button>;
      })}
    </div>
  </section>;
}

function Session({ api, enterpriseId, renderGovernance, allowed, enabled }: LakehouseProps) {
  const t = useBusinessText(messages);
  const locale = useBusinessLocale();
  const available = enabled && allowed && !!enterpriseId;
  const [tab, setTab] = useState("governance");
  const [industry, setIndustry] = useState<Industry>(industries[0].id);
  const [theme, setTheme] = useState<Theme | "">("");
  const [firstPages, setFirstPages] = useState<FirstPages>({});
  const [page, setPage] = useState<Page>(blankPage);
  const [busy, setBusy] = useState(available);
  const [error, setError] = useState(false);
  const [source, setSource] = useState<Source | null>(null);
  const request = useRef<AbortController | null>(null);
  const panel = useRef<HTMLElement>(null);
  const focusIndustry = useRef(false);

  // The overview and the detail tab share the same three authorized first pages.
  // Nothing here requests source documents or runs a governance assessment.
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!available) return;
    const abort = new AbortController();
    request.current = abort;
    async function loadFirstPages(signal: AbortSignal) {
      const results = await Promise.allSettled(industries.map(item =>
        api.list(enterpriseId, 1, { industry: item.id }, signal)));
      if (signal.aborted) return;
      const pages: FirstPages = {};
      industries.forEach(({ id }, index) => {
        const result = results[index];
        pages[id] = result.status === "fulfilled" ? result.value : null;
      });
      const selected = industries.find(item => pages[item.id]?.items.length) ?? industries.find(item => pages[item.id]) ?? industries[0];
      setFirstPages(pages);
      setIndustry(selected.id);
      setPage(pages[selected.id] ?? blankPage);
      setError(!pages[selected.id]);
      setBusy(false);
    }
    void loadFirstPages(abort.signal);
    return () => request.current?.abort();
  }, [api, enterpriseId, available, revision]);

  useEffect(() => {
    if (tab === "industry" && focusIndustry.current) {
      focusIndustry.current = false;
      panel.current?.focus({ preventScroll: true });
      panel.current?.scrollIntoView({ block: "start" });
    }
  }, [tab]);

  function startRequest() {
    request.current?.abort();
    const abort = new AbortController();
    request.current = abort;
    setBusy(true);
    setError(false);
    setSource(null);
    return abort.signal;
  }

  function refresh() {
    request.current?.abort();
    setBusy(true);
    setPage(blankPage);
    setTheme("");
    setError(false);
    setSource(null);
    setFirstPages({});
    setRevision(value => value + 1);
  }

  async function read(selected: Industry, selectedTheme: Theme | "", n = 1) {
    const signal = startRequest();
    setIndustry(selected);
    setTheme(selectedTheme);
    setPage({ ...blankPage, page: n });
    try {
      const result = await api.list(enterpriseId, n, { industry: selected, ...(selectedTheme ? { theme: selectedTheme } : {}) }, signal);
      if (signal.aborted) return;
      setPage(result);
      if (!selectedTheme && n === 1) setFirstPages(previous => ({ ...previous, [selected]: result }));
    } catch {
      if (!signal.aborted) {
        setError(true);
        if (!selectedTheme && n === 1) setFirstPages(previous => ({ ...previous, [selected]: null }));
      }
    } finally { if (!signal.aborted) setBusy(false); }
  }

  function showIndustry(id: Industry) {
    if (tab === "governance") {
      focusIndustry.current = true;
      setTab("industry");
    }
    const cached = firstPages[id];
    if (!cached) { void read(id, ""); return; }
    request.current?.abort();
    setIndustry(id);
    setTheme("");
    setPage(cached);
    setSource(null);
    setError(false);
    setBusy(false);
  }

  async function open(batch: BatchSummary) {
    const signal = startRequest();
    try {
      const detail: Batch = await api.detail(enterpriseId, batch.id, signal);
      if (signal.aborted) return;
      const row = detail.rows.find(item => item.documentId && item.revision);
      if (!row) { setError(true); return; }
      const value = await api.source(enterpriseId, row.id, signal);
      if (!signal.aborted) setSource(value);
    } catch { if (!signal.aborted) setError(true); }
    finally { if (!signal.aborted) setBusy(false); }
  }

  const overview = available && <IndustryOverview pages={firstPages} loading={busy && !Object.keys(firstPages).length}
    onRefresh={refresh} onSelect={showIndustry} />;
  const detail = !available ? <section className={s.root}><h2>{t("行业数据库")}</h2><p>{t("当前没有行业资料查看权限。")}</p></section> : <section ref={panel} tabIndex={-1} className={s.root} aria-label={t("行业数据库")} aria-busy={busy}>
    <header><div><h2>{t("行业数据库")}</h2><p>{t("按行业查资料，再查看入库记录与保存原文。")}</p></div><button disabled={busy} onClick={()=>void read(industry,theme,page.page)}>{t("刷新行业资料")}</button></header>
    <div className={s.cards}>{industries.map((item,i)=><button className={s.card} key={item.id} aria-pressed={industry===item.id} onClick={() => showIndustry(item.id)} disabled={busy}>
      <span className={s.code}>{["ENERGY","ELECTRONICS","AUTOMOTIVE"][i]}</span><h3>{t(item.name)}</h3><span>{item.product}</span>
      <strong>{firstPages[item.id]?.total ?? "—"}<small>{t("已入库批次")}</small></strong><span className={s.topic}>{Object.values(themes).map(x=>t(x)).join(" / ")}</span>
    </button>)}</div>
    <div className={s.filters}><h3>{t(industries.find(x=>x.id===industry)!.name)}</h3><label>{t("主题")} <select value={theme} disabled={busy} onChange={e=>void read(industry,e.target.value as Theme | "")}><option value="">{t("全部主题")}</option>{Object.entries(themes).map(([id,name])=><option key={id} value={id}>{t(name)}</option>)}</select></label></div>
    {error && <p role="alert">{t("无法读取行业资料，请重试并核对当前权限。")}</p>}
    {busy && <p role="status">{t("读取中…")}</p>}
    {!error && !busy && !page.items.length && <p>{t("此行业暂无已入库资料，可在治理批次中导入。")}</p>}
    <div className={s.rows}>{page.items.map(batch=><article key={batch.id}><div><strong>{t(themes[batch.theme])}</strong><p>{t("入库时间")}：{new Date(batch.createdAt).toLocaleString(locale,{hour12:false})}</p><small>{batch.importedRows} {t("已导入")} / {batch.totalRows}</small></div><button disabled={busy || !batch.importedRows && !batch.duplicateRows} onClick={()=>void open(batch)}>{t("查看保存原文")}</button></article>)}</div>
    <nav className={s.pager} aria-label={t("行业数据库")}><button disabled={busy || page.page<=1} onClick={()=>void read(industry,theme,page.page-1)}>{t("上一页")}</button><span>{page.page} / {Math.max(1,Math.ceil(page.total/20))} · {page.total}</span><button disabled={busy || page.page*20>=page.total} onClick={()=>void read(industry,theme,page.page+1)}>{t("下一页")}</button></nav>
    {source && <article className={s.source} aria-label={t("查看保存原文")}><header><div><h3>{source.title}</h3><p>{t("资料版本")} {source.revision} · {new Date(source.savedAt).toLocaleString(locale)}</p></div><button onClick={()=>setSource(null)}>{t("收起原文")}</button></header><p className={s.content}>{source.content}</p></article>}
    <p className={s.note}>{t("批次与原文均按当前企业授权读取。")}</p>
  </section>;
  return <RetainedTabs label={t("数据湖仓")} active={tab} onChange={setTab} tabs={[
    { id: "governance", label: t("数据治理与字段关系"), view: renderGovernance(overview) },
    { id: "industry", label: t("行业数据库"), view: detail },
  ]} />;
}
