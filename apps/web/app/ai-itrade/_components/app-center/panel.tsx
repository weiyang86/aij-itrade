"use client";

import { useEffect, useId, useRef, useState } from "react";
import { clientApi } from "../../../components/client-api.mjs";
import { ShellIcon, type ShellIconName } from "../shell/Icon";
import { useBusinessLocale, useBusinessText } from "../business-locale/context";
import { applicationCategories, demoApplications, type DemoActivation, type DemoApplication } from "./contract";
import { applicationMessages } from "./messages";
import styles from "./app-center.module.css";

const endpoint = "/client/plugins/ai-itrade/member-billing/demo-applications";
const icons: Record<DemoApplication["category"], ShellIconName> = {
  "EMAI营销大师": "marketing", "EMAI企微平台": "chat", "E-Mind智能体协同中台": "knowledge", "Ego记忆空间": "database",
};
type ActivationList = { state: "loading" | "failed" } | { state: "ready"; values: DemoActivation[] };

function usePrice() {
  const locale = useBusinessLocale();
  const t = useBusinessText(applicationMessages);
  const currency = new Intl.NumberFormat(locale, { style: "currency", currency: "CNY", maximumFractionDigits: 0 });
  return (variant: DemoApplication["variants"][number]) => variant.priceMinor === null
    ? t("定制询价") : currency.format(variant.priceMinor / 100) + (variant.startingAt ? t("起") : "");
}

function ApplicationDialog({ app, activation, ready, onActivate, onClose }: {
  app: DemoApplication;
  activation?: DemoActivation;
  ready: boolean;
  onActivate: (activation: DemoActivation) => void;
  onClose: () => void;
}) {
  const t = useBusinessText(applicationMessages);
  const locale = useBusinessLocale();
  const price = usePrice();
  const title = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const submitting = useRef(false);
  const [variantId, setVariantId] = useState(app.variants[0].id);
  const [checkout, setCheckout] = useState(false);
  const [status, setStatus] = useState<"pending" | "failed" | "success">();
  const variant = app.variants.find(item => item.id === (activation?.variantId ?? variantId)) ?? app.variants[0];
  const pending = status === "pending";

  useEffect(() => {
    const node = dialog.current;
    node?.showModal();
    return () => { if (node?.open) node.close(); };
  }, []);

  async function confirm() {
    if (submitting.current || activation || !ready) return;
    submitting.current = true;
    setStatus("pending");
    try {
      const value = await clientApi<DemoActivation>(endpoint, { method: "POST", body: JSON.stringify({ appId: app.id, variantId: variant.id }) });
      onActivate(value);
      setStatus("success");
    } catch { setStatus("failed"); }
    finally { submitting.current = false; }
  }

  return <dialog ref={dialog} className={styles.dialog} aria-labelledby={title} onCancel={event => { event.preventDefault(); if (!pending) onClose(); }}>
    <header className={styles.dialogHeader}>
      <div><p>{app.category}</p><h2 id={title}>{app.name}</h2></div>
      <button className={styles.secondary} type="button" disabled={pending} onClick={onClose}>{t("关闭")}</button>
    </header>
    <div className={styles.dialogBody}>
      <p>{app.description}</p>
      {activation ? <div className={styles.confirmation}>
        <h3 role="status">{t(status === "success" ? "模拟开通成功" : "演示已开通")}</h3>
        <p>{variant.name} · {t("开通时间")} {new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(activation.activatedAt))}</p>
      </div> : checkout ? <div className={styles.confirmation}>
        <h3>{t("模拟支付")}</h3>
        <p>{variant.name} · {t("市场参考价")} {price(variant)}</p>
        <p>{t("模拟支付仅用于演示，实际扣款 ¥0，扣除积分 0。")}</p>
      </div> : <fieldset className={styles.variants}>
        <legend>{t("选择版本")} · {t("市场参考价")}</legend>
        {app.variants.map(item => <label key={item.id} data-selected={variant.id === item.id}>
          <input name="application-variant" type="radio" checked={variant.id === item.id} onChange={() => setVariantId(item.id)} />
          <span>{item.name}</span><strong>{price(item)}</strong>
        </label>)}
      </fieldset>}
      {app.notes && <p className={styles.note}>{app.notes}</p>}
      {status === "failed" && <p role="alert" className={styles.error}>{t("开通未确认，请重试。")}</p>}
    </div>
    {!activation && <footer className={styles.dialogFooter}>
      {checkout && <button className={styles.secondary} type="button" disabled={pending} onClick={() => { setStatus(undefined); setCheckout(false); }}>{t("返回详情")}</button>}
      <button className={styles.primary} type="button" disabled={!ready || pending} onClick={() => { if (checkout) void confirm(); else setCheckout(true); }}>
        {t(pending ? "正在开通…" : checkout ? "确认模拟支付" : "模拟支付")}
      </button>
    </footer>}
  </dialog>;
}

export function ApplicationCenter() {
  const t = useBusinessText(applicationMessages);
  const price = usePrice();
  const [snapshot, setSnapshot] = useState<ActivationList>({ state: "loading" });
  const [revision, setRevision] = useState(0);
  const [activeOnly, setActiveOnly] = useState(false);
  const [category, setCategory] = useState<DemoApplication["category"]>();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<DemoApplication>();
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const abort = new AbortController();
    void clientApi<DemoActivation[]>(endpoint, { signal: abort.signal }).then(values => {
      if (!abort.signal.aborted) setSnapshot({ state: "ready", values });
    }).catch(() => { if (!abort.signal.aborted) setSnapshot({ state: "failed" }); });
    return () => abort.abort();
  }, [revision]);

  const activations = new Map(snapshot.state === "ready" ? snapshot.values.map(item => [item.appId, item]) : []);
  const term = query.trim().toLocaleLowerCase();
  const results = demoApplications.filter(app => (!category || app.category === category) && (!activeOnly || activations.has(app.id))
    && (!term || [app.name, app.category, app.description, ...app.variants.map(item => item.name)].some(text => text.toLocaleLowerCase().includes(term))));

  function closeDetails() {
    setSelected(undefined);
    requestAnimationFrame(() => trigger.current?.focus());
  }

  return <section className={styles.center} aria-labelledby="app-center-title">
    <header className={styles.heading}>
      <div><h1 id="app-center-title">{t("应用中心")}</h1><p>{t("查看版本与演示开通状态。")}</p></div>
      <label className={styles.search}><ShellIcon name="search" /><input type="search" aria-label={t("搜索应用或版本")} placeholder={t("搜索应用或版本")} value={query} onChange={event => setQuery(event.target.value)} /></label>
    </header>
    <div className={styles.tabs} role="group" aria-label={t("应用中心")}>
      <button type="button" aria-pressed={!activeOnly} onClick={() => setActiveOnly(false)}>{t("产品目录")}</button>
      <button type="button" aria-pressed={activeOnly} onClick={() => setActiveOnly(true)}>{t("已开通应用")}{snapshot.state === "ready" && <span>{activations.size}</span>}</button>
    </div>
    <div className={styles.catalog}>
      <aside className={styles.filters} aria-label={t("产品系列")}>
        <h2>{t("产品系列")}</h2>
        <button type="button" aria-pressed={category === undefined} onClick={() => setCategory(undefined)}><ShellIcon name="apps" />{t("全部系列")}</button>
        {applicationCategories.map(item => <button key={item} type="button" aria-pressed={category === item} onClick={() => setCategory(item)}><ShellIcon name={icons[item]} />{item}</button>)}
      </aside>
      <div className={styles.results}>
        <p className={styles.count} aria-live="polite">{t("{count} 个应用", { count: results.length })}</p>
        {snapshot.state === "loading" && <p role="status" className={styles.note}>{t("正在读取开通记录…")}</p>}
        {snapshot.state === "failed" && <p role="alert" className={styles.error}>{t("无法读取开通记录。")} <button type="button" className={styles.secondary} onClick={() => { setSnapshot({ state: "loading" }); setRevision(value => value + 1); }}>{t("重试")}</button></p>}
        {results.length > 0 ? <div className={styles.cards}>
          {results.map(app => {
            const activation = activations.get(app.id);
            return <article key={app.id} className={styles.card} data-category={applicationCategories.indexOf(app.category)}>
              <div className={styles.cardTitle}><span className={styles.icon}><ShellIcon name={icons[app.category]} /></span><div><p>{app.category}</p><h2>{app.name}</h2></div></div>
              <p className={styles.description}>{app.description}</p>
              <div className={styles.cardMeta}>{activation ? <span className={styles.active}>{t("演示已开通")}</span> : <>
                <strong>{price(app.variants[0])}{app.variants.length > 1 && app.variants[0].priceMinor !== null ? t("起") : ""}</strong>
                {app.variants.length > 1 && <span>{t("{value} 个版本", { value: app.variants.length })}</span>}
              </>}</div>
              <button type="button" className={styles.details} aria-label={`${t("查看详情")} ${app.name}`} onClick={event => { trigger.current = event.currentTarget; setSelected(app); }}>{t("查看详情")} <span aria-hidden="true">↗</span></button>
            </article>;
          })}
        </div> : (!activeOnly || snapshot.state === "ready") && <div className={styles.empty}>
          <p>{t(activeOnly && activations.size === 0 ? "暂无已开通应用" : "暂无匹配应用")}</p>
          {(category || term) && <button type="button" className={styles.secondary} onClick={() => { setCategory(undefined); setQuery(""); }}>{t("清空筛选")}</button>}
        </div>}
      </div>
    </div>
    {selected && <ApplicationDialog key={selected.id} app={selected} ready={snapshot.state === "ready"} activation={activations.get(selected.id)} onClose={closeDetails}
      onActivate={record => setSnapshot(current => current.state === "ready" ? { state: "ready", values: [...current.values.filter(item => item.appId !== record.appId), record] } : { state: "ready", values: [record] })} />}
  </section>;
}
