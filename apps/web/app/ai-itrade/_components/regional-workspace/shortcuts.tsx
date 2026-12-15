"use client";

import { useState, useSyncExternalStore } from "react";
import { useBusinessText } from "../business-locale/context";
import { ShellIcon } from "../shell/Icon";
import { companyApps, marketCodes, markets, officeTools, type AppLink } from "./model";
import { messages } from "./messages";
import styles from "./regional.module.css";

function subscribeClock(notify: () => void) {
  const timer = window.setInterval(notify, 500);
  return () => window.clearInterval(timer);
}

function nowInSeconds() { return Math.floor(Date.now() / 1000); }
function noServerTime() { return null; }

const clocks = marketCodes.map(code => {
  const timeZone = markets[code].zone;
  const face = new Intl.DateTimeFormat("en-GB", { timeZone, hourCycle: "h23", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const zone = new Intl.DateTimeFormat("en", { timeZone, timeZoneName: "shortOffset" });
  return { code, face, zone };
});

export function MarketClocks() {
  const t = useBusinessText(messages);
  const seconds = useSyncExternalStore(subscribeClock, nowInSeconds, noServerTime);
  const now = seconds === null ? null : new Date(seconds * 1000);
  return <section className={styles.clockBar} aria-label={t("市场实时时钟")}>
    <h2><ShellIcon name="globe" />{t("市场实时时钟")}</h2>
    <ul>{clocks.map(({ code, face, zone }) => {
      const market = markets[code];
      const offset = now ? zone.formatToParts(now).find(part => part.type === "timeZoneName")?.value.replace("GMT", "UTC") : "—";
      return <li key={code}><small>{t(market.region)}</small>
        <time dateTime={now?.toISOString()}>{now ? face.format(now) : "--:--:--"}</time>
        <small>{t(market.city)} · {offset}</small></li>;
    })}</ul>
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
  const [category, select] = useState(0);
  const office = officeTools[category];
  return <div className={styles.shortcutPanels}>
    <section className={styles.panel} aria-label={t("常用应用")}>
      <h2><ShellIcon name="home" />{t("常用应用")}</h2>
      <Links items={companyApps} />
    </section>
    <section className={styles.panel} aria-label={t("日常办公")}>
      <header className={styles.panelHeader}><h2><ShellIcon name="trade" />{t("日常办公")}</h2>
        <div className={styles.segments} aria-label={t("日常办公")}>
          {officeTools.map((group, index) => <button key={group.label} type="button" aria-pressed={category === index}
            onClick={() => select(index)}>{t(group.label)}</button>)}
        </div>
      </header>
      <Links items={office.items} />
    </section>
  </div>;
}
