"use client";

import { useEffect, useRef, useState } from "react";
import { clientApi } from "../../../components/client-api.mjs";
import { useBusinessLocale, useBusinessText } from "../business-locale/context";
import { billingApplications, billingOffers, billingSupportUrl, billingTiers, includedApplications, pointExchange,
  type BillingAccount, type BillingOffer, type BillingRequest, type BillingState, type BillingTier } from "./contract";
import { messages } from "./messages";
import styles from "./billing.module.css";

const base = "/client/plugins/ai-itrade/member-billing";
export const billingHref = "/ai-itrade/settings?tab=billing";
const titles = { website: "AI 建站", knowledge: "企业知识问答", reports: "经营分析报告" } as const;
const descriptions = {
  website: "官网草稿、响应式预览与 HTML 导出",
  knowledge: "在授权资料内问答，带来源引用",
  reports: "经营指标分析、历史报告与 Word 导出",
} as const;
const perks: Record<BillingTier, string> = {
  free: "基础工作台、业务记录与运营日历",
  plus: "AI 营销、活动线索、贸易文档与风险核对",
  pro: "Plus 服务、企业 RAG 问答和经营分析报告",
};
const recharge = ["points-100", "points-300", "points-1000"] as const;

function useBillingData() {
  const [data, setData] = useState<BillingState>();
  const [failed, setFailed] = useState(false);
  const [revision, reload] = useState(0);
  useEffect(() => {
    const abort = new AbortController();
    void clientApi<BillingState>(base, { signal: abort.signal }).then(value => {
      if (!abort.signal.aborted) { setData(value); setFailed(false); }
    }).catch(() => {
      if (!abort.signal.aborted) { setData(undefined); setFailed(true); }
    });
    return () => abort.abort();
  }, [revision]);
  return { data, failed, refresh: () => reload(value => value + 1) };
}

export function BillingProfileEntry() {
  const t = useBusinessText(messages);
  const { data, failed } = useBillingData();
  return <div className={styles.profileBilling}>
    <p><span>{t("订阅档位")}</span><strong className={styles.planBadge} data-plan={data?.account.tier}>{data?.account.tier ?? "—"}</strong></p>
    <a href={billingHref}><span>{t("积分余额")}</span><strong>{data ? t("{count} 积分", { count: data.account.points.toLocaleString() }) : "—"}</strong></a>
    {failed && <small>{t("账户暂时无法读取")}</small>}
  </div>;
}

type Tab = "plans" | "apps" | "topup";
const tabs: readonly [Tab, string][] = [["plans", "SaaS订阅分层模式"], ["apps", "附加服务"], ["topup", "积分充值"]];

function Currency({ minor }: { minor: number }) {
  const locale = useBusinessLocale();
  return <strong>{new Intl.NumberFormat(locale, { style: "currency", currency: "CNY", maximumFractionDigits: 0 }).format(minor / 100)}</strong>;
}

function SupportRequest({ order }: { order: BillingRequest }) {
  const t = useBusinessText(messages);
  const [copy, setCopy] = useState<"copied" | "failed">();
  return <div className={styles.requestReference}>
    <p>{t("联系在线客服，提供申请编号，由客服确认后处理。")}</p>
    <p><strong>{t("申请编号")}</strong> <code>{order.id}</code></p>
    <div className={styles.actions}>
      <a className={styles.primary} href={billingSupportUrl} target="_blank" rel="noopener noreferrer">{t("联系客服")} ↗</a>
      <button type="button" onClick={() => {
        if (!navigator.clipboard) { setCopy("failed"); return; }
        void navigator.clipboard.writeText(order.id).then(() => setCopy("copied")).catch(() => setCopy("failed"));
      }}>{t("复制编号")}</button>
      {copy && <span role="status">{t(copy === "copied" ? "已复制" : "暂时无法复制，请选中编号复制。")}</span>}
    </div>
  </div>;
}

function BillingDialog({ choice, snapshot, pending, failed, submissionFailed, order, choose, request, close }: {
  choice: Tab; snapshot?: BillingAccount; pending?: BillingOffer; failed: boolean; submissionFailed: boolean; order?: BillingRequest;
  choose: (tab: Tab) => void; request: (offer: BillingOffer) => void; close: () => void;
}) {
  const t = useBusinessText(messages);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); };
  }, []);
  const canRequest = !!snapshot && !pending && !failed;
  const buy = (code: BillingOffer, label: string, disabled = false) => <button type="button" className={styles.primary}
    disabled={!canRequest || disabled} onClick={() => request(code)}>{t(pending === code ? "正在提交" : label)}</button>;
  return <dialog ref={ref} className={styles.modal} aria-label={t("订阅、应用与积分充值")} onCancel={event => { event.preventDefault(); close(); }}>
    <header><h2>{t("订阅、应用与积分充值")}</h2><button type="button" onClick={close}>{t("关闭")}</button></header>
    <div className={styles.modalBody}>
      <div className={styles.tabs} role="group" aria-label={t("订阅、应用与积分充值")}>
        {tabs.map(([key, label]) => <button key={key} type="button" aria-pressed={choice === key} onClick={() => choose(key)}>{t(label)}</button>)}
      </div>
      <p className={styles.note}>{t("首发参考价，服务范围与到账由客服确认。")}</p>
      <div className={styles.offerGrid}>
        {choice === "plans" && billingTiers.map(tier => (
          <article className={styles.offer} data-plan={tier} key={tier}>
            <h3>{tier}</h3><div className={styles.offerPrice}><Currency minor={tier === "free" ? 0 : billingOffers[tier].priceMinor} />{tier !== "free" && <span>{t("每 30 天")}</span>}</div>
            <p>{t(perks[tier])}</p>
            {tier === "free" ? (snapshot?.tier === tier && <span className={styles.planBadge}>{t("当前档位")}</span>) :
              buy(tier, snapshot?.tier === tier ? "申请续订" : "申请订阅", tier === "plus" && snapshot?.tier === "pro")}
          </article>
        ))}
        {choice === "apps" && billingApplications.map(code => {
          const included = !!snapshot && includedApplications[snapshot.tier].includes(code);
          const active = !!snapshot?.applications[code];
          const offer = billingOffers[code];
          return <article className={styles.offer} key={code}>
            <h3>{t(titles[code])}</h3><div className={styles.offerPrice}><Currency minor={offer.priceMinor} /><span>{t("每 30 天")}</span></div>
            <p>{t(descriptions[code])}</p>
            {included || active ? <div className={styles.actions}>
              <a href={offer.href}>{t(included ? "套餐已包含" : "进入应用")} ↗</a>
              {!included && buy(code, "申请续订")}
            </div> : buy(code, "申请开通")}
          </article>;
        })}
        {choice === "topup" && recharge.map(code => (
          <article className={styles.offer} key={code}>
            <h3>{t("{count} 积分", { count: billingOffers[code].points })}</h3>
            <div className={styles.offerPrice}><Currency minor={billingOffers[code].priceMinor} /></div>
            {buy(code, "申请充值")}
          </article>
        ))}
      </div>
      {choice === "topup" && <p className={styles.note}>{t("积分可由客服用于结算单独开通的应用。")}</p>}
      {order && <SupportRequest key={order.id} order={order} />}
      {submissionFailed && <p role="alert">{t("暂时无法提交申请，请刷新账户后重试。")}</p>}
      {!snapshot && <p role="status">{t(failed ? "账户暂时无法读取" : "正在读取账户")}</p>}
    </div>
  </dialog>;
}

export function MemberBillingPanel() {
  const t = useBusinessText(messages);
  const locale = useBusinessLocale();
  const { data, failed, refresh } = useBillingData();
  const [view, setView] = useState<Tab>();
  const [pending, setPending] = useState<BillingOffer>();
  const [order, setOrder] = useState<BillingRequest>();
  const [requestFailed, setRequestFailed] = useState(false);
  const dialogTrigger = useRef<HTMLButtonElement>(null);
  const submitting = useRef(false);

  async function request(offer: BillingOffer) {
    if (submitting.current) return;
    submitting.current = true;
    setPending(offer); setRequestFailed(false);
    try {
      setOrder(await clientApi<BillingRequest>(base + "/requests", { method: "POST", body: JSON.stringify({ offer }) }));
      refresh();
    } catch { setRequestFailed(true); }
    finally { submitting.current = false; setPending(undefined); }
  }

  function close() {
    setView(undefined);
    window.requestAnimationFrame(() => dialogTrigger.current?.focus());
  }

  return <section className={styles.billing} aria-label={t("积分余额")}>
    <header className={styles.hero}>
      <div><p>{t("积分余额")}</p><h2>{data ? t("{count} 积分", { count: data.account.points.toLocaleString(locale) }) : "—"}</h2>
        <p>{t("积分可由客服用于结算单独开通的应用。")}</p></div>
      <div className={styles.tier}>
        <p>{t("订阅档位")}</p><strong className={styles.planBadge} data-plan={data?.account.tier}>{data?.account.tier ?? "—"}</strong>
        {data?.account.tierUntil && <p>{t("有效至 {date}", { date: new Intl.DateTimeFormat(locale).format(new Date(data.account.tierUntil)) })}</p>}
      </div>
      <button className={styles.primary} type="button" onClick={event => { dialogTrigger.current = event.currentTarget; setOrder(undefined); setRequestFailed(false); setView("plans"); }}>{t("充值")}</button>
    </header>
    <section className={styles.exchange} aria-labelledby="points-exchange-title">
      <h3 id="points-exchange-title">{t("积分兑换比例")}</h3>
      <div>
        <p>{t("人民币兑换")}</p>
        <strong>{t("1 积分 = {value} 元人民币", { value: (pointExchange.cnyMinorPerPoint / 100).toLocaleString(locale) })}</strong>
      </div>
      <div>
        <p>{t("Token 参考换算")}</p>
        <strong>{t("1 积分 = {value} Token", { value: pointExchange.tokensPerPoint.toLocaleString(locale) })}</strong>
      </div>
      <p className={styles.note}>{t("Token 用量以模型运行记录为准。")}</p>
    </section>
    {!data && <p className={styles.note} role={failed ? "alert" : "status"}>{t(failed ? "账户暂时无法读取" : "正在读取账户")}{failed && <button type="button" onClick={refresh}>{t("刷新")}</button>}</p>}
    <div className={styles.history}>
      <header><h3>{t("申请记录")}</h3><button type="button" onClick={refresh}>{t("刷新")}</button></header>
      {data?.requests.length ? <ul>{data.requests.map(item => {
        const offer = billingOffers[item.offer];
        const name = "points" in offer ? t("{count} 积分", { count: offer.points }) : "href" in offer ? t(titles[item.offer as keyof typeof titles]) : item.offer;
        return <li key={item.id}><span><strong>{name}</strong><small>{new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(item.createdAt))}</small></span>
          <span><Currency minor={item.priceMinor} /><small>{t(item.status === "pending" ? "待客服确认" : "已完成")}</small></span>
          {item.status === "pending" && <button type="button" onClick={event => {
            dialogTrigger.current = event.currentTarget; setOrder(item); setView(offer.kind === "recharge" ? "topup" : offer.kind === "subscription" ? "plans" : "apps");
          }}>{t("联系客服")}</button>}
        </li>;
      })}</ul> : data && <p className={styles.note}>{t("暂无申请")}</p>}
    </div>
    {view && <BillingDialog choice={view} snapshot={data?.account} pending={pending} failed={failed} submissionFailed={requestFailed} order={order}
      choose={tab => { setOrder(undefined); setView(tab); }} close={close} request={offer => void request(offer)} />}
  </section>;
}
