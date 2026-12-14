"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Batch, BatchSummary, Industry, IndustryCatalogApi, Source, Theme } from "../industry-catalog/types";
import { useBusinessText } from "../business-locale/context";
import { industryCatalogMessages as catalogMessages } from "../industry-catalog/messages";
import type { BusinessMessages } from "../business-locale/text";
import { WorkspaceTabs } from "../knowledge-portal/retained-tabs";
import s from "./styles.module.css";

const industries = [
  { id: "sample-industry-1", name: "新能源与便携储能", product: "P500 · 512Wh / 500W" },
  { id: "sample-industry-2", name: "3C 消费电子", product: "H30 · 30W" },
  { id: "sample-industry-3", name: "汽车零配件", product: "F12" },
] as const;
const themes = { compliance: "合规核对", "overseas-market": "海外市场", "trade-operations": "贸易运营" } as const;
const messages: BusinessMessages = { ...catalogMessages,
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
export function IndustryLakehouse(props: Props & { governanceView: ReactNode }) {
  const t = useBusinessText(messages);
  return <WorkspaceTabs label={t("数据湖仓")} tabs={[
    { id: "governance", label: t("数据治理与字段关系"), view: props.governanceView },
    { id: "industry", label: t("行业数据库"), view: <IndustryDatabases {...props} /> },
  ]} />;
}
export function IndustryDatabases(props: Props) {
  const t = useBusinessText(messages);
  return props.allowed && props.enabled ? <Session key={JSON.stringify([props.enterpriseId,props.sessionKey])} {...props} />
    : <section className={s.root}><h2>{t("行业数据库")}</h2><p>{t("当前没有行业资料查看权限。")}</p></section>;
}
function Session({ api, enterpriseId }: Props) {
  const t = useBusinessText(messages);
  const [industry,setIndustry]=useState<Industry>("sample-industry-1"),[theme,setTheme]=useState<Theme | "">("");
  const [counts,setCounts]=useState<Partial<Record<Industry,number>>>({}),[page,setPage]=useState<Page>({items:[],page:1,total:0});
  const [busy,setBusy]=useState(true),[error,setError]=useState(false),[source,setSource]=useState<Source | null>(null);
  const active=useRef(true), request=useRef<AbortController | null>(null), sourceRequest=useRef<AbortController | null>(null);
  useEffect(()=>{ active.current=true; const abort=new AbortController();
    void Promise.all(industries.map(async item=>[item.id,await api.list(enterpriseId,1,{industry:item.id},abort.signal)] as const))
      .then(values=>{if(!abort.signal.aborted && active.current){setCounts(Object.fromEntries(values.map(([id,value])=>[id,value.total])));setPage(values[0][1]);setBusy(false);}})
      .catch(()=>{if(!abort.signal.aborted && active.current){setError(true);setBusy(false);}});
    return ()=>{active.current=false;abort.abort();request.current?.abort();sourceRequest.current?.abort();};
  },[api,enterpriseId]);
  async function read(selected: Industry, selectedTheme: Theme | "", n=1) {
    request.current?.abort(); sourceRequest.current?.abort(); const abort=new AbortController();request.current=abort;
    setIndustry(selected);setTheme(selectedTheme);setBusy(true);setError(false);setSource(null);setPage({items:[],page:n,total:0});
    try { const result=await api.list(enterpriseId,n,{industry:selected,...(selectedTheme ? {theme:selectedTheme} : {})},abort.signal);
      if(!abort.signal.aborted && active.current){setPage(result);if(!selectedTheme)setCounts(c=>({...c,[selected]:result.total}));}
    } catch {if(!abort.signal.aborted && active.current)setError(true);}
    finally {if(!abort.signal.aborted && active.current)setBusy(false);}
  }
  async function open(batch: BatchSummary) {
    sourceRequest.current?.abort();const abort=new AbortController();sourceRequest.current=abort;setBusy(true);setError(false);setSource(null);
    try {const detail: Batch=await api.detail(enterpriseId,batch.id,abort.signal);const row=detail.rows.find(r=>r.documentId && r.revision);
      if(row){const value=await api.source(enterpriseId,row.id,abort.signal);if(!abort.signal.aborted && active.current)setSource(value);}
    } catch {if(!abort.signal.aborted && active.current)setError(true);}
    finally {if(!abort.signal.aborted && active.current)setBusy(false);}
  }
  return <section className={s.root} aria-label={t("行业数据库")} aria-busy={busy}>
    <header><div><h2>{t("行业数据库")}</h2><p>{t("按行业查资料，再查看入库记录与保存原文。")}</p></div><button disabled={busy} onClick={()=>void read(industry,theme,page.page)}>{t("刷新行业资料")}</button></header>
    <div className={s.cards}>{industries.map((item,i)=><button className={s.card} key={item.id} aria-pressed={industry===item.id} onClick={()=>void read(item.id,"")} disabled={busy}>
      <span className={s.code}>{["ENERGY","ELECTRONICS","AUTOMOTIVE"][i]}</span><h3>{t(item.name)}</h3><span>{item.product}</span>
      <strong>{counts[item.id] ?? "—"}<small>{t("已入库批次")}</small></strong><span className={s.topic}>{Object.values(themes).map(x=>t(x)).join(" / ")}</span>
    </button>)}</div>
    <div className={s.filters}><h3>{t(industries.find(x=>x.id===industry)!.name)}</h3><label>{t("主题")} <select value={theme} disabled={busy} onChange={e=>void read(industry,e.target.value as Theme | "")}><option value="">{t("全部主题")}</option>{Object.entries(themes).map(([id,name])=><option key={id} value={id}>{t(name)}</option>)}</select></label></div>
    {error && <p role="alert">{t("无法读取行业资料，请重试并核对当前权限。")}</p>}
    {busy && <p role="status">{t("读取中…")}</p>}
    {!error && !busy && !page.items.length && <p>{t("此行业暂无已入库资料，可在治理批次中导入。")}</p>}
    <div className={s.rows}>{page.items.map(batch=><article key={batch.id}><div><strong>{t(themes[batch.theme])}</strong><p>{t("入库时间")}：{new Date(batch.createdAt).toLocaleString("zh-CN",{hour12:false})}</p><small>{batch.importedRows} {t("已导入")} / {batch.totalRows}</small></div><button disabled={busy || !batch.importedRows && !batch.duplicateRows} onClick={()=>void open(batch)}>{t("查看保存原文")}</button></article>)}</div>
    <nav className={s.pager} aria-label={t("行业数据库")}><button disabled={busy || page.page<=1} onClick={()=>void read(industry,theme,page.page-1)}>{t("上一页")}</button><span>{page.page} / {Math.max(1,Math.ceil(page.total/20))} · {page.total}</span><button disabled={busy || page.page*20>=page.total} onClick={()=>void read(industry,theme,page.page+1)}>{t("下一页")}</button></nav>
    {source && <article className={s.source} aria-label={t("查看保存原文")}><header><div><h3>{source.title}</h3><p>{t("资料版本")} {source.revision} · {new Date(source.savedAt).toLocaleString("zh-CN")}</p></div><button onClick={()=>setSource(null)}>{t("收起原文")}</button></header><p className={s.content}>{source.content}</p></article>}
    <p className={s.note}>{t("批次与原文均按当前企业授权读取。")}</p>
  </section>;
}
