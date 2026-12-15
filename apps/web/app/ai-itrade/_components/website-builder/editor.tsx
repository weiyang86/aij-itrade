"use client";
import { useId, useRef, useState, type ChangeEvent, type CompositionEvent, type FocusEvent } from "react";
import { Button } from "antd";
import { WEBSITE_DRAFT_LIMITS as limits, WEBSITE_THEMES, type WebsiteDraft, type WebsiteEntry, type WebsiteTheme } from "@aij/contracts";
import { useBusinessText } from "../business-locale/context";
import type { PreferenceLanguage } from "../personal-preferences/types";
import { capWebsiteInput } from "./input";
import { websiteMessages } from "./messages";
import styles from "./styles.module.css";

const languageOptions: ReadonlyArray<[PreferenceLanguage, string]> = [["zh", "简体中文"], ["en", "English"], ["id", "Bahasa Indonesia"], ["th", "ไทย"], ["vi", "Tiếng Việt"]];
const themeNames = { ocean: "海湾蓝", forest: "松针绿", ink: "深墨灰" } as const;
type FieldElement = HTMLInputElement | HTMLTextAreaElement;
type CompositionChange = (active: boolean) => void;

function DraftField({ label, value, limit, rows, onChange, onComposition }: {
  label: string; value: string; limit: number; rows?: number; onChange: (value: string) => void; onComposition: CompositionChange;
}) {
  const id = useId();
  const composing = useRef(false);
  const [candidate, setCandidate] = useState<string | null>(null);
  const editing = candidate ?? value;
  const change = (event: ChangeEvent<FieldElement>) => {
    const text = event.currentTarget.value;
    if (composing.current) setCandidate(text);
    else onChange(capWebsiteInput(text, limit));
  };
  const start = (event: CompositionEvent<FieldElement>) => {
    composing.current = true;
    setCandidate(event.currentTarget.value);
    onComposition(true);
  };
  const finish = (event: CompositionEvent<FieldElement> | FocusEvent<FieldElement>) => {
    if (!composing.current) return;
    composing.current = false;
    onChange(capWebsiteInput(event.currentTarget.value, limit));
    setCandidate(null);
    onComposition(false);
  };
  const field = { id, value: editing, maxLength: candidate === null ? limit : undefined, onChange: change,
    onCompositionStart: start, onCompositionEnd: finish, onBlur: finish, "aria-describedby": `${id}-limits` };
  return <div className={styles.field}>
    <div className={styles.fieldHeading}><label htmlFor={id}>{label}</label><span id={`${id}-limits`} className={editing.length >= limit ? styles.atLimit : undefined}>{editing.length} / {limit}</span></div>
    {rows ? <textarea rows={rows} {...field} /> : <input type="text" {...field} />}
  </div>;
}

function Entries({ type, rows, onChange, onComposition }: {
  type: "products" | "news"; rows: readonly WebsiteEntry[]; onChange: (rows: WebsiteEntry[]) => void; onComposition: CompositionChange;
}) {
  const t = useBusinessText(websiteMessages);
  return <fieldset className={styles.entries}>
    <legend>{t(type === "products" ? "产品与服务" : "企业新闻")}</legend>
    {rows.map((row, index) => <div className={styles.entry} key={index}>
      <DraftField label={t("名称或标题")} value={row.title} limit={limits.itemTitle} onComposition={onComposition}
        onChange={title => onChange(rows.map((item, i) => i === index ? { ...item, title } : item))} />
      <DraftField label={t("正文")} rows={2} value={row.text} limit={limits.itemText} onComposition={onComposition}
        onChange={text => onChange(rows.map((item, i) => i === index ? { ...item, text } : item))} />
      <Button htmlType="button" size="small" onClick={() => onChange(rows.filter((_, i) => i !== index))}>{t("移除条目")}</Button>
    </div>)}
    <Button htmlType="button" size="small" disabled={rows.length >= limits.items} onClick={() => onChange([...rows, { title: "", text: "" }])}>
      ＋ {t(type === "products" ? "添加产品" : "添加新闻")}
    </Button>
  </fieldset>;
}

export function WebsiteEditor({ draft, language, change, onLanguage, onComposition }: {
  draft: WebsiteDraft; language: PreferenceLanguage; change: (value: Partial<WebsiteDraft>) => void;
  onLanguage: (value: PreferenceLanguage) => void; onComposition: CompositionChange;
}) {
  const t = useBusinessText(websiteMessages);
  return <div className={styles.editor}>
    <DraftField label={t("企业名称")} value={draft.name} limit={limits.name} onComposition={onComposition} onChange={name => change({ name })} />
    <DraftField label={t("首页标题")} value={draft.headline} limit={limits.headline} onComposition={onComposition} onChange={headline => change({ headline })} />
    <DraftField label={t("首页简介")} rows={2} value={draft.intro} limit={limits.intro} onComposition={onComposition} onChange={intro => change({ intro })} />
    <DraftField label={t("企业介绍")} rows={4} value={draft.about} limit={limits.about} onComposition={onComposition} onChange={about => change({ about })} />
    <Entries type="products" rows={draft.products} onChange={products => change({ products })} onComposition={onComposition} />
    <Entries type="news" rows={draft.news} onChange={news => change({ news })} onComposition={onComposition} />
    <DraftField label={t("公开联系方式")} rows={2} value={draft.contact} limit={limits.contact} onComposition={onComposition}
      onChange={contact => change({ contact })} />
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
