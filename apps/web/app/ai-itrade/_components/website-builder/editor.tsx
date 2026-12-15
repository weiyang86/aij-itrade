"use client";
import { Button, Input } from "antd";
import { WEBSITE_DRAFT_LIMITS as limits, WEBSITE_THEMES, type WebsiteDraft, type WebsiteEntry, type WebsiteTheme } from "@aij/contracts";
import { useBusinessText } from "../business-locale/context";
import type { PreferenceLanguage } from "../personal-preferences/types";
import { websiteMessages } from "./messages";
import styles from "./styles.module.css";

const languageOptions: ReadonlyArray<[PreferenceLanguage, string]> = [["zh", "简体中文"], ["en", "English"], ["id", "Bahasa Indonesia"], ["th", "ไทย"], ["vi", "Tiếng Việt"]];
const themeNames = { ocean: "海湾蓝", forest: "松针绿", ink: "深墨灰" } as const;

function Entries({ type, rows, onChange }: { type: "products" | "news"; rows: readonly WebsiteEntry[]; onChange: (rows: WebsiteEntry[]) => void }) {
  const t = useBusinessText(websiteMessages);
  return <fieldset className={styles.entries}>
    <legend>{t(type === "products" ? "产品与服务" : "企业新闻")}</legend>
    {rows.map((row, index) => <div className={styles.entry} key={index}>
      <label>{t("名称或标题")}<Input maxLength={limits.itemTitle} value={row.title}
        onChange={e => onChange(rows.map((item, i) => i === index ? { ...item, title: e.target.value } : item))} /></label>
      <label>{t("正文")}<Input.TextArea rows={2} maxLength={limits.itemText} value={row.text}
        onChange={e => onChange(rows.map((item, i) => i === index ? { ...item, text: e.target.value } : item))} /></label>
      <Button htmlType="button" size="small" onClick={() => onChange(rows.filter((_, i) => i !== index))}>{t("移除条目")}</Button>
    </div>)}
    <Button htmlType="button" size="small" disabled={rows.length >= limits.items} onClick={() => onChange([...rows, { title: "", text: "" }])}>
      ＋ {t(type === "products" ? "添加产品" : "添加新闻")}
    </Button>
  </fieldset>;
}

export function WebsiteEditor({ draft, language, change, onLanguage }: {
  draft: WebsiteDraft; language: PreferenceLanguage; change: (value: Partial<WebsiteDraft>) => void; onLanguage: (value: PreferenceLanguage) => void;
}) {
  const t = useBusinessText(websiteMessages);
  return <div className={styles.editor}>
    <label>{t("企业名称")}<Input maxLength={limits.name} value={draft.name} onChange={e => change({ name: e.target.value })} /></label>
    <label>{t("首页标题")}<Input maxLength={limits.headline} value={draft.headline} onChange={e => change({ headline: e.target.value })} /></label>
    <label>{t("首页简介")}<Input.TextArea rows={2} maxLength={limits.intro} value={draft.intro} onChange={e => change({ intro: e.target.value })} /></label>
    <label>{t("企业介绍")}<Input.TextArea rows={4} maxLength={limits.about} value={draft.about} onChange={e => change({ about: e.target.value })} /></label>
    <Entries type="products" rows={draft.products} onChange={products => change({ products })} />
    <Entries type="news" rows={draft.news} onChange={news => change({ news })} />
    <label>{t("公开联系方式")}<Input.TextArea rows={2} maxLength={limits.contact} value={draft.contact} onChange={e => change({ contact: e.target.value })} /></label>
    <div className={styles.settings}>
      <label>{t("网站语言")}<select value={language} onChange={e => onLanguage(e.target.value as PreferenceLanguage)}>
        {languageOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select></label>
      <label>{t("主题配色")}<select value={draft.theme} onChange={e => change({ theme: e.target.value as WebsiteTheme })}>
        {WEBSITE_THEMES.map(theme => <option key={theme} value={theme}>{t(themeNames[theme])}</option>)}
      </select></label>
    </div>
  </div>;
}
