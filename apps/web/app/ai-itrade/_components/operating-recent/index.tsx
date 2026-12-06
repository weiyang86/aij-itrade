"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import { localizeMessage } from "../business-overview/ui-text";

import { useEffect, useState, useSyncExternalStore } from "react";
import type { OperatingWorkspaceProps } from "../operating-workspace/types";
import type { BusinessOverviewSnapshotV2, MetricIdV2 } from "../business-overview-extension/types";
import { createBusinessOverviewControllerV2 } from "../business-overview-extension/state";
import { formatOverviewTime } from "../business-overview/model";
import { ShellIcon, type ShellIconName } from "../shell/Icon";
import s from "./recent.module.css";
export type OperatingRecentProps = Pick<OperatingWorkspaceProps, "api" | "enterprise" | "sessionKey" | "onOpenRecord" | "navigationItems" | "onNavigate"> & { snapshot: BusinessOverviewSnapshotV2 };
const cards: { id: MetricIdV2; title: string; href: string; icon: ShellIconName; note: string }[] = [
  { id: "marketing-tasks", title: "最近的营销任务", href: "/ai-itrade/marketing", icon: "marketing", note: "当前窗口最近创建的任务" },
  { id: "trade-documents", title: "最近的贸易文档", href: "/ai-itrade/trade-documents", icon: "trade", note: "当前窗口最近创建的文档" },
  { id: "lead-records", title: "跨境沟通动态", href: "/ai-itrade/communication", icon: "chat", note: "当前展示授权线索记录，外部渠道未接入" },
];
type Card = typeof cards[number];
function RecentSession({ props, card }: { props: OperatingRecentProps; card: Card }) {
  const t = useBusinessText(messages);
  // Feed the actual parent server snapshot into the ORIGINAL controller; its original
  // validators, PAGE_SIZE=20, asOf/enterprise checks, cancellation and safe open remain sole owners.
  const makeApi = () => ({ overview: async () => props.snapshot, details: props.api.details });
  const [controller] = useState(() => createBusinessOverviewControllerV2({ api: makeApi(), enterpriseId: props.snapshot.enterpriseId, synthetic: props.snapshot.synthetic, onOpenRecord: props.onOpenRecord }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useEffect(() => { let current = true; void controller.refresh(props.snapshot.days).then(() => { if (current && controller.getSnapshot().overview) void controller.selectMetric(card.id); }); return () => { current = false; controller.dispose(); }; }, [controller, card.id, props.snapshot.days]);
  useEffect(() => { controller.setApi(makeApi()); controller.setOnOpenRecord(props.onOpenRecord); });
  const d = state.details;
  return <>
    {(state.pending || !d && !localizeMessage(t, state.error)) && <p role="status" className={s.empty}>{t("正在读取授权记录…")}</p>}
    {localizeMessage(t, state.error) && <div role="alert" className={s.error}>{localizeMessage(t, state.error)}{!state.denied && <button type="button" disabled={!!state.pending} onClick={() => void controller.page(1, card.id)}>{t("重试记录")}</button>}</div>}
    {d && <><p className={s.meta}>{t("本窗口共 {value0} 条 · 展示最近 {value1} 条", { value0: d.total, value1: Math.min(3, d.items.length) })}</p>
      {d.items.length ? <ul className={s.rows}>{d.items.slice(0, 3).map(row => <li key={row.id}><button type="button" disabled={!!state.pending || !props.onOpenRecord} onClick={() => controller.open(row.id)} aria-label={t("打开最近记录：{value0}", { value0: row.title })}>
        <span className={s.rowIcon}><ShellIcon name={card.icon} /></span><span><strong>{row.title}</strong><small>{formatOverviewTime(row.createdAt)}{"status" in row ? ` · ${row.status}` : ""}</small><small>{t("记录：{value0}", { value0: row.id })}</small></span><span aria-hidden="true">›</span>
      </button></li>)}</ul> : <p role="status" className={s.empty}>{t("此时间窗口暂无可见记录。")}</p>}</>}
  </>;
}
export function OperatingRecentRecords(props: OperatingRecentProps) {
  const t = useBusinessText(messages);
  if (!props.enterprise || !props.sessionKey || props.enterprise.id !== props.snapshot.enterpriseId) return null;
  return <div className={s.recent} aria-label={t("最近业务与沟通记录")}>{cards.map(card => {
    const nav = props.navigationItems.find(n => n.href.split("?")[0] === card.href), metric = props.snapshot.metrics.find(m => m.id === card.id);
    return <section key={card.id} className={s.card} aria-label={t(card.title)}><header><h2><ShellIcon name={card.icon} />{t(card.title)}</h2></header><p className={s.note}>{t(card.note)}</p>
      {metric?.status === "ready" && nav ? <RecentSession key={JSON.stringify([props.sessionKey, props.enterprise!.id, props.snapshot.synthetic, props.snapshot.asOf, props.snapshot.days, card.id, !!props.onOpenRecord])} props={props} card={card} />
        : <p role="status" className={s.empty}>{nav ? metric?.reason ?? t("此项数据暂未接入") : t("当前账号没有此模块的授权入口")}</p>}
      {nav && <footer><a href={nav.href} onClick={e => { if (props.onNavigate && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey) { e.preventDefault(); props.onNavigate(nav.href); } }}>{t("查看全部")}<span aria-hidden="true"> →</span></a></footer>}
    </section>;
  })}</div>;
}
