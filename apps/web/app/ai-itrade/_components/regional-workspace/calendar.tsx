"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useBusinessLocale, useBusinessText } from "../business-locale/context";
import { ShellIcon } from "../shell/Icon";
import type { OperatingSummaryApi } from "../operating-cockpit/summary-types";
import { calendarEvents, dateFor, marketCodes, markets, monthGrid, moveDate, moveMonth, relevantEvents, type CalendarEvent, type CalendarSnapshot, type Market } from "./model";
import { messages } from "./messages";
import styles from "./regional.module.css";

type Translate = ReturnType<typeof useBusinessText>;
const weekdays = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];

function marketName(event: CalendarEvent, t: Translate) {
  return t(event.market ? markets[event.market].region : "多个市场");
}

function Highlights({ events, today, open }: { events: CalendarEvent[]; today: string; open: (day: string, trigger: HTMLButtonElement) => void }) {
  const t = useBusinessText(messages);
  const [position, setPosition] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const count = events.length, visible = events[position % Math.max(count, 1)];
  useEffect(() => {
    if (count < 2 || hovered || focused || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => setPosition(value => (value + 1) % count), 4500);
    return () => window.clearInterval(timer);
  }, [count, hovered, focused]);

  return <div className={styles.ticker} onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}
    onFocus={() => setFocused(true)} onBlur={event => {
      if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
    }}>
    <strong>{t("运营头条")}</strong>
    {visible ? <button type="button" className={styles.currentHeadline} onClick={event => open(visible.date < today ? today : visible.date, event.currentTarget)}>
      <span>{visible.date <= today ? t("今天") : visible.date.slice(5)}</span>
      <span>{marketName(visible, t)} · {t(visible.title)}</span>
    </button> : <span className={styles.tickerEmpty}>{t("近期暂无已收录热点")}</span>}
    {count > 1 && <button type="button" className={styles.nextHeadline} aria-label={t("下一条头条")}
      onClick={() => setPosition(value => (value + 1) % count)}>→</button>}
  </div>;
}

function DateDetails({ date, events, format, close }: { date: string; events: CalendarEvent[]; format: (date: string) => string; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), t = useBusinessText(messages);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const onClose = () => {
      if (element.open) return;
      close();
    };
    element.addEventListener("close", onClose);
    element.showModal();
    return () => {
      element.removeEventListener("close", onClose);
      if (element.open) element.close();
    };
  }, [close]);

  return <dialog ref={ref} className={styles.details} aria-label={t("运营热点详情")}>
    <header><h2>{format(date)}</h2><button type="button" onClick={() => ref.current?.close()}>{t("关闭")}</button></header>
    <ul>{events.map(event => <li key={event.kind + event.market + event.date + event.title}>
      <p className={styles.eventMeta}>{marketName(event, t)} · {t(event.kind === "campaign" ? "营销规划" : event.regional ? "地区假期" : "节假日")}</p>
      <h3>{t(event.title)}</h3>
      <p>{t(event.kind === "campaign"
        ? "提前确认活动报名、素材、库存和发货安排。具体活动时间与优惠以各平台公告为准。"
        : "提前核对当地仓库、承运商、结算机构和客服的服务时间，按市场调整交付承诺。")}</p>
      <a href={event.url} target="_blank" rel="noopener noreferrer">{t("查看来源")} ↗</a>
    </li>)}</ul>
  </dialog>;
}

type RequestCalendar = NonNullable<OperatingSummaryApi["readCalendar"]>;
export function RegionalCalendar({ enterpriseId, readCalendar }: { enterpriseId: string; readCalendar?: RequestCalendar }) {
  const t = useBusinessText(messages), locale = useBusinessLocale();
  const [now, setNow] = useState<Date>();
  const [market, setMarket] = useState<Market | "all">("all");
  const [selectedMonth, setSelectedMonth] = useState<string>();
  const [day, setDay] = useState<string>();
  const dialogTrigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (day || !dialogTrigger.current) return;
    dialogTrigger.current.focus({ preventScroll: true });
    dialogTrigger.current = null;
  }, [day]);
  const [data, setData] = useState<{ snapshot?: CalendarSnapshot; failed: boolean }>({ failed: false });
  useEffect(() => {
    const first = setTimeout(() => setNow(new Date()), 0);
    const timer = setInterval(() => setNow(new Date()), 30_000);
    return () => { clearTimeout(first); clearInterval(timer); };
  }, []);

  const referenceMonth = now && dateFor(now).slice(0, 7);
  useEffect(() => {
    if (!readCalendar || !referenceMonth) return;
    const controller = new AbortController();
    const load = () => void readCalendar({ enterpriseId, signal: controller.signal })
      .then(snapshot => { if (!controller.signal.aborted) setData({ snapshot, failed: false }); })
      .catch(() => { if (!controller.signal.aborted) setData(old => ({ snapshot: old.snapshot, failed: true })); });
    load();
    // Open dashboards may cross the start of a month before the scheduled fetch finishes.
    const timer = setInterval(load, 300_000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [enterpriseId, readCalendar, referenceMonth]);

  const today = now && dateFor(now, market === "all" ? markets.CN.zone : markets[market].zone);
  const currentMonth = today?.slice(0, 7), month = selectedMonth ?? currentMonth;
  const currentYear = today?.slice(0, 4), displayedYear = month?.slice(0, 4);
  const events = useMemo(() => currentYear && displayedYear
    ? relevantEvents(calendarEvents([currentYear, displayedYear, String(Number(currentYear) + 1)], data.snapshot), market) : [],
  [currentYear, displayedYear, data.snapshot, market]);
  const dateFormatter = useMemo(() => new Intl.DateTimeFormat(locale, { timeZone: "UTC", dateStyle: "full" }), [locale]);
  const monthFormatter = useMemo(() => new Intl.DateTimeFormat(locale, { timeZone: "UTC", month: "long", year: "numeric" }), [locale]);
  const at = (date: string) => events.filter(event => event.date <= date && event.end > date);
  const headlines = today ? events.filter(event => event.end > today && event.date <= moveDate(today, 28))
    .sort((a, b) => a.date.localeCompare(b.date)).slice(0, 12) : [];
  const closeDay = useCallback(() => setDay(undefined), []);
  const openDay = (date: string, trigger: HTMLButtonElement) => { setSelectedMonth(date.slice(0, 7)); dialogTrigger.current = trigger; setDay(date); };

  return <section className={`${styles.panel} ${styles.calendar}`} aria-label={t("中国与东南亚运营日历")}>
    <header className={styles.panelHeader}>
      <h2><ShellIcon name="globe" />{t("中国与东南亚运营日历")}</h2>
      <label className={styles.marketSelect}>{t("市场")} <select value={market} onChange={event => setMarket(event.target.value as Market | "all")}>
        <option value="all">{t("全部市场")}</option>
        {marketCodes.map(code => <option key={code} value={code}>{t(markets[code].region)}</option>)}
      </select></label>
    </header>
    {today && <Highlights events={headlines} today={today} open={openDay} />}
    {month && currentMonth && <div className={styles.monthNav}>
      <button type="button" aria-label={t("上个月")} disabled={month <= moveMonth(currentMonth, -12)}
        onClick={() => setSelectedMonth(moveMonth(month, -1))}>←</button>
      <strong>{monthFormatter.format(new Date(month + "-01"))}</strong>
      <button type="button" aria-label={t("下个月")} disabled={month >= moveMonth(currentMonth, 12)}
        onClick={() => setSelectedMonth(moveMonth(month, 1))}>→</button>
      <button type="button" className={styles.returnToday} onClick={() => setSelectedMonth(undefined)}>{t("本月")}</button>
    </div>}
    {month && <div>
      <div className={styles.weekdays}>{weekdays.map(label => <span key={label}>{t(label)}</span>)}</div>
      <ol className={styles.monthDays}>{monthGrid(month).map(date => {
        const hits = at(date), ownMonth = date.startsWith(month), active = date === today;
        return <li key={date} data-outside={!ownMonth} data-today={active} data-event={hits.length && ownMonth ? true : undefined}>
          {ownMonth && hits.length ? <button type="button" aria-current={active ? "date" : undefined} onClick={event => openDay(date, event.currentTarget)}
            aria-label={dateFormatter.format(new Date(date)) + " · " + hits.map(event => t(event.title)).join("、")}>
            <span>{Number(date.slice(-2))}</span><small>{t(hits[0].title)}{hits.length > 1 && <b> +{hits.length - 1}</b>}</small>
          </button> : <span>{Number(date.slice(-2))}</span>}
        </li>;
      })}</ol>
    </div>}
    <footer className={styles.calendarNote}>
      <span>{t("节假日按月同步，营销节点供排期参考。")}</span>
      <span>{data.snapshot?.month === referenceMonth && !data.failed && data.snapshot
        ? (market === "all" ? data.snapshot.unavailable.length > 0 : data.snapshot.unavailable.includes(market))
          ? t("部分来源待更新") : t("已同步 {month}", { month: data.snapshot.month ?? "" })
        : data.snapshot?.month ? t("最近同步 {month}", { month: data.snapshot.month })
          : t("节假日来源待同步")}</span>
    </footer>
    {day && <DateDetails date={day} events={at(day)} format={date => dateFormatter.format(new Date(date))} close={closeDay} />}
  </section>;
}
