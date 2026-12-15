"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, ConfigProvider, Input, Segmented, theme } from "antd";
import { readWebsiteCopy, WEBSITE_DRAFT_LIMITS as limits, type WebsiteCopy, type WebsiteDraft, type WebsiteTurn } from "@aij/contracts";
import { useBusinessLocale, useBusinessText } from "../business-locale/context";
import { RetainedTabs } from "../knowledge-portal/retained-tabs";
import { preferenceLanguageOptions } from "../personal-preferences/dictionary";
import type { PreferenceLanguage } from "../personal-preferences/types";
import type { WebsiteBuilderApi, WebsiteRequest } from "./api";
import { WebsiteEditor } from "./editor";
import { capWebsiteInput } from "./input";
import { websiteDraftInstruction, websiteMessages } from "./messages";
import { renderWebsite, websiteFilename, websiteReady } from "./render";
import styles from "./styles.module.css";

type Pending = { value: WebsiteRequest; runId?: string; reads: number };
function bodyCopy(draft: WebsiteDraft): WebsiteCopy {
  const { name, headline, intro, about, products, news } = draft;
  return readWebsiteCopy({ name, headline, intro, about, products, news });
}
const failed = "本次 AI 回答未完成，已保留当前网站内容。";
const uncertain = "暂时无法确认回答状态，可以恢复本次请求。";
const studioTheme = { algorithm: theme.darkAlgorithm, token: {
  colorPrimary: "#77e8d5", colorInfo: "#79b7ff", colorBgContainer: "#102438", colorBorder: "#395670",
  colorText: "#eaf4fc", colorTextSecondary: "#a7bccf", borderRadius: 8,
} };

export function WebsiteBuilderPanel({ api, enterprise, canUseAi }: {
  api: WebsiteBuilderApi; enterprise: { id: string; name: string }; canUseAi: boolean;
}) {
  const t = useBusinessText(websiteMessages);
  const locale = useBusinessLocale();
  const [draft, setDraft] = useState<WebsiteDraft>(() => ({
    name: capWebsiteInput(enterprise.name, limits.name), headline: "", intro: "", about: "", products: [], news: [], contact: "", theme: "ocean",
  }));
  const [language, setLanguage] = useState<PreferenceLanguage>(locale);
  const [suggestion, setSuggestion] = useState<WebsiteCopy | null>(null);
  const [tab, setTab] = useState("chat");
  const [mode, setMode] = useState<"desktop" | "mobile">("desktop");
  const [message, setMessage] = useState("");
  const [turns, setTurns] = useState<WebsiteTurn[]>([]);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [downloadError, setDownloadError] = useState(false);
  const [composing, setComposing] = useState(false);
  const [preview, setPreview] = useState({ draft, language });
  const active = useRef<AbortController | null>(null);
  const log = useRef<HTMLDivElement>(null);
  const displayed = useMemo(() => suggestion ? { ...draft, ...suggestion } : draft, [draft, suggestion]);
  const html = useMemo(() => renderWebsite(preview.draft, preview.language), [preview]);
  const updatingPreview = composing || preview.draft !== displayed || preview.language !== language;
  const downloadable = !suggestion && !updatingPreview && websiteReady(draft);
  const { id: enterpriseId } = enterprise;

  useEffect(() => {
    const pause = () => {
      if (!active.current) return;
      active.current.abort();
      active.current = null;
      setBusy(false);
      setError(uncertain);
    };
    window.addEventListener("pagehide", pause);
    return () => { active.current?.abort(); window.removeEventListener("pagehide", pause); };
  }, []);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [tab, turns.length, pending?.value.requestKey]);
  useEffect(() => {
    if (!updatingPreview || composing) return;
    const timer = setTimeout(() => setPreview({ draft: displayed, language }), 280);
    return () => clearTimeout(timer);
  }, [composing, displayed, language, updatingPreview]);

  const execute = useCallback(async (operation: Pending) => {
    if (!canUseAi || active.current) return;
    const abort = new AbortController();
    active.current = abort;
    setBusy(true);
    setError("");
    try {
      const value = operation.runId ? await api.read(enterpriseId, operation.runId, abort.signal)
        : await api.submit(enterpriseId, operation.value, abort.signal);
      if (abort.signal.aborted) return;
      api.deliver(value, run => {
        if (operation.runId && run.runId !== operation.runId) throw new Error("Website run reference changed");
        if (run.status === "queued" || run.status === "running") {
          setPending({ ...operation, runId: run.runId, reads: operation.reads + Number(!!operation.runId) });
          return;
        }
        setPending(null);
        if (run.status === "succeeded") {
          setTurns(current => [...current, { role: "user", text: operation.value.message }, { role: "assistant", text: run.suggestion.reply }]);
          if (run.suggestion.draft) setSuggestion(run.suggestion.draft);
        } else if (run.status === "failed") {
          setMessage(current => current || operation.value.message);
          setError(run.code === "WEBSITE_OUTPUT_INVALID" ? "AI 返回的文案格式有误，请换一种说法或直接编辑内容。" : failed);
        }
      });
    } catch (failure) {
      if (abort.signal.aborted) return;
      const status = failure && typeof failure === "object" && "status" in failure ? Number(failure.status) : 0;
      if ([400, 401, 403, 404, 409, 410, 429].includes(status)) {
        setPending(null);
        setMessage(current => current || operation.value.message);
        setError(status === 429 ? "已达到 AI 使用限制，仍可编辑和下载网站。" : failed);
      } else setError(uncertain);
    } finally {
      if (active.current === abort) {
        active.current = null;
        if (!abort.signal.aborted) setBusy(false);
      }
    }
  }, [api, canUseAi, enterpriseId]);
  useEffect(() => {
    if (!pending?.runId || busy || error || pending.reads >= 16) return;
    const timeout = setTimeout(() => void execute(pending), Math.min(8000, 2000 + pending.reads * 500));
    return () => clearTimeout(timeout);
  }, [busy, error, execute, pending]);

  function startWriting(instruction: string, source: WebsiteDraft) {
    if (!canUseAi || pending || !instruction.trim() || active.current) return false;
    const operation = { value: { requestKey: crypto.randomUUID(), message: instruction.trim(), draft: bodyCopy(source), history: turns.slice(-limits.history) }, reads: 0 };
    setPending(operation);
    void execute(operation);
    return true;
  }
  function send() {
    if (startWriting(message, displayed)) setMessage("");
  }
  function helpWrite() {
    if (composing || !draft.name.trim()) return;
    const label = preferenceLanguageOptions.find(option => option.value === language)?.label ?? language;
    if (startWriting(t(websiteDraftInstruction, { language: label }), draft)) setTab("chat");
  }
  const waiting = busy || (!!pending && !error && pending.reads < 16);
  const conversation = <div className={styles.chat}>
    <div className={styles.log} ref={log} role="log" aria-label={t("建站对话")} tabIndex={0}>
      {turns.length === 0 && <div className={styles.assistant}><strong className={styles.replyLabel}>{t("建站助手")}</strong>
        <p>{t("告诉我企业做什么、想让访客了解什么。也可以先给我已有的产品或新闻简介。")}</p></div>}
      {turns.map((turn, index) => turn.role === "user" ? <p className={styles.user} key={index}>{turn.text}</p>
        : <div className={styles.assistant} key={index}><strong className={styles.replyLabel}>{t("建站助手")}</strong><p>{turn.text}</p></div>)}
      {pending && <p className={styles.user}>{pending.value.message}</p>}
      {waiting && <div className={styles.progress} role="status"><span aria-hidden="true"><i /><i /><i /></span>{t("AI 正在整理官网文案…")}</div>}
    </div>
    {error && <Alert type="warning" title={t(error)} showIcon />}
    {!canUseAi && <Alert type="info" title={t("当前账号可编辑网站。使用 AI 需要建站及 AI 执行与读取权限。")} />}
    {pending && !waiting && <Button onClick={() => void execute(pending)}>{t(pending.runId ? "继续查看回答" : "恢复本次请求")}</Button>}
    <form className={styles.composer} onSubmit={event => { event.preventDefault(); send(); }}>
      <label htmlFor="website-message">{t("建站需求")}</label>
      <Input.TextArea id="website-message" rows={3} maxLength={limits.message} value={message} placeholder={t("例如：我们做家居纺织品，主要面向海外经销商。")}
        disabled={!canUseAi || !!pending} onChange={e => setMessage(e.target.value)}
        onKeyDown={event => {
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.nativeEvent.isComposing) { event.preventDefault(); send(); }
        }} />
      <Button type="primary" htmlType="submit" disabled={!canUseAi || !!pending || !message.trim()}>{t("发送")}</Button>
    </form>
  </div>;
  return <ConfigProvider theme={studioTheme}><section className={styles.workspace} aria-label={t("AI建站")}>
    <header className={styles.heading}>
      <div className={styles.headingCopy}><h1>{t("AI 建站工作台")}</h1><p>{t("用对话起草首页，也可以直接编辑内容。")}</p></div>
      <div className={styles.export}>
        <Button type="primary" disabled={!downloadable} onClick={() => {
          try { api.download(html, websiteFilename(draft.name)); setDownloadError(false); }
          catch { setDownloadError(true); }
        }}>{t("下载 HTML")}</Button>
        {!downloadable && <small>{t(suggestion ? "采用或放弃建议后即可下载当前文案。" : updatingPreview
          ? "预览正在更新" : "填写企业名称、首页标题，并完成至少一个内容栏目后即可下载。")}</small>}
        {downloadError && <small role="alert">{t("下载暂不可用，请重新确认当前企业。")}</small>}
      </div>
    </header>
    <div className={styles.panels}>
      <section className={styles.controls}>
        <RetainedTabs active={tab} onChange={setTab} label={t("AI建站")} tabs={[
          { id: "chat", label: t("建站对话"), view: conversation },
          { id: "content", label: t("编辑内容"), view: <div className={styles.editorPane}>
            <div className={styles.editorScroll}><WebsiteEditor draft={draft} language={language} onComposition={setComposing}
              change={patch => { setDraft(current => ({ ...current, ...patch })); setSuggestion(null); }} onLanguage={setLanguage} /></div>
            <div className={styles.editorActions}>
              <Button type="primary" loading={waiting} disabled={!canUseAi || Boolean(pending) || composing || !draft.name.trim()}
                onClick={helpWrite}>{t("一键AI帮写")}</Button>
              <small>{t("根据已填内容补写，预览确认后采用。")}</small>
            </div>
          </div> },
        ]} />
      </section>
      <section className={styles.preview} aria-label={t("官网预览")}>
        <div className={styles.previewBar}><div className={styles.previewTitle}><h2>{t("官网预览")}</h2>
          <span className={styles.previewStatus} data-updating={updatingPreview}><i aria-hidden="true" />{t(updatingPreview ? "预览正在更新" : "预览已同步")}</span></div><Segmented
          value={mode} options={[{ label: t("桌面"), value: "desktop" }, { label: t("手机"), value: "mobile" }]}
          onChange={setMode} /></div>
        {suggestion && <div className={styles.proposal}>
          <strong>{t("预览 AI 建议")}</strong>
          <Button size="small" type="primary" onClick={() => { setDraft(value => ({ ...value, ...suggestion })); setSuggestion(null); }}>{t("采用文案")}</Button>
          <Button size="small" onClick={() => setSuggestion(null)}>{t("放弃本次改动")}</Button>
        </div>}
        <div className={styles.canvas}>
          <iframe className={mode === "mobile" ? styles.mobile : undefined} title={t("官网预览")} sandbox="" referrerPolicy="no-referrer" srcDoc={html} />
        </div>
      </section>
    </div>
  </section></ConfigProvider>;
}
