"use client";

import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useBusinessLocale, useBusinessText } from "../business-locale/context";
import { ShellIcon } from "../shell/Icon";
import { companyApps, marketCodes, markets, officeTools, type AppLink, type Market } from "./model";
import { messages } from "./messages";
import styles from "./regional.module.css";

// Country mappings from IANA tzdata 2026f zone1970.tab, public domain.
import countryTimeZones from "./country-time-zones.json";

const zonesByCountry: Readonly<Record<string, readonly string[]>> = countryTimeZones;

function subscribeClock(notify: () => void) {
  const timer = window.setInterval(notify, 500);
  return () => window.clearInterval(timer);
}

function nowInSeconds() { return Math.floor(Date.now() / 1000); }
function noServerTime() { return null; }

function clockFormatters(timeZone: string) {
  return {
    face: new Intl.DateTimeFormat("en-GB", { timeZone, hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit" }),
    zone: new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "shortOffset" }),
  };
}

const clocks = Object.fromEntries(marketCodes.map(code => [code, clockFormatters(markets[code].zone)])) as Record<Market, ReturnType<typeof clockFormatters>>;
let marketLookup: { expires: number; result: Promise<string | null> } | undefined;

function countryFromIp() {
  if (marketLookup && marketLookup.expires > Date.now()) return marketLookup.result;
  const result = fetch("https://api.country.is/", {
    credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(8000),
  }).then(async response => {
    if (!response.ok) return null;
    const data = await response.json() as { country?: unknown } | null;
    const code = data?.country;
    return typeof code === "string" && Object.hasOwn(zonesByCountry, code) ? code : null;
  }).catch(() => null);
  marketLookup = { expires: Date.now() + 15 * 60_000, result };
  return result;
}

function ClockFace({ format, now }: { format: ReturnType<typeof clockFormatters>; now: Date | null }) {
  const offset = now ? format.zone.formatToParts(now).find(part => part.type === "timeZoneName")?.value.replace("GMT", "UTC") : "—";
  return <span className={styles.clockFace}>
    <time dateTime={now?.toISOString()}>{now ? format.face.format(now) : "--:--:--"}</time>
    <small>{offset}</small>
  </span>;
}

export function MarketClocks() {
  const t = useBusinessText(messages);
  const locale = useBusinessLocale();
  const [country, setCountry] = useState<string | null>(null);
  const market = country && Object.hasOwn(markets, country) ? country as Market : null;
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const root = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const seconds = useSyncExternalStore(subscribeClock, nowInSeconds, noServerTime);
  const clock = useMemo(() => {
    const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const detectedZones = country ? zonesByCountry[country] : [];
    const timeZone = detectedZones.includes(deviceZone)
      ? deviceZone
      : market ? markets[market].zone : detectedZones[0] ?? deviceZone;
    try { return clockFormatters(timeZone); }
    catch { return clockFormatters(deviceZone); }
  }, [country, market]);
  const countryName = useMemo(() => country ? new Intl.DisplayNames(locale, { type: "region" }).of(country) : undefined, [country, locale]);
  const now = seconds === null ? null : new Date(seconds * 1000);

  useEffect(() => {
    let current = true;
    void countryFromIp().then(code => { if (current) setCountry(code); });
    return () => { current = false; };
  }, []);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false); };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  return <section ref={root} className={styles.clockBar} aria-label={t("市场实时时钟")}
    onKeyDown={event => {
      if (event.key !== "Escape" || !open) return;
      event.stopPropagation();
    setOpen(false);
    trigger.current?.focus();
    }}>
    <button ref={trigger} type="button" className={styles.clockTrigger} aria-expanded={open} aria-controls={panelId} onClick={() => setOpen(value => !value)}>
      <ShellIcon name="globe" />
      <span className={styles.clockLabel}>{market ? t(markets[market].region) : countryName ?? t("设备本地时间")}</span>
      <ClockFace format={clock} now={now} />
      <span className={styles.clockChevron}><ShellIcon name="chevron-down" /></span>
    </button>
    <div id={panelId} className={styles.clockPopover} hidden={!open}>
      <h2>{t("全部市场时钟")}</h2>
      <ul>{open && marketCodes.map(code => <li key={code} data-current={code === market}>
        <span>{t(markets[code].region)} <small>{code === "SG" ? "" : t(markets[code].city)}</small></span>
        <ClockFace format={clocks[code]} now={now} />
      </li>)}</ul>
    </div>
  </section>;
}

function Links({ items }: { items: readonly AppLink[] }) {
  const t = useBusinessText(messages);
  return <ul className={styles.linkGrid}>{items.map(item => <li key={item.url}>
    <a href={item.url} target="_blank" rel="noopener noreferrer">
      <span className={styles.appIcon} data-tone={item.tone}><ShellIcon name={item.icon} /></span>
      <span><strong>{t(item.name)}</strong><small>{t(item.description)}</small></span>
      <span className={styles.linkArrow} aria-hidden="true">↗</span>
    </a>
  </li>)}</ul>;
}

export function WorkspaceShortcuts() {
  const t = useBusinessText(messages);
  const [category, select] = useState<number | null>(null);
  const office = category === null ? undefined : officeTools[category];
  return <section className={styles.panel} aria-label={t("应用与办公")}>
    <header className={styles.panelHeader}><h2><ShellIcon name="home" />{t("应用与办公")}</h2>
      <div className={styles.segments} role="group" aria-label={t("应用与办公")}>
        <button type="button" aria-pressed={!office} onClick={() => select(null)}>{t("常用应用")}</button>
        <button type="button" aria-pressed={!!office} onClick={() => select(category ?? 0)}>{t("日常办公")}</button>
      </div>
    </header>
    {office && <div className={styles.officeFilters} role="group" aria-label={t("日常办公")}>
      {officeTools.map((group, index) => <button key={group.label} type="button" aria-pressed={category === index}
        onClick={() => select(index)}>{t(group.label)}</button>)}
    </div>}
    <div aria-label={t(office ? "日常办公" : "常用应用")}><Links items={office?.items ?? companyApps} /></div>
  </section>;
}
