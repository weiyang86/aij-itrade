"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import { localizeMessage } from "../business-overview/ui-text";

import { useId, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { createPersonalFilesStore, FILE_ACCEPT, sizeLabel, statusLabels } from "./store";
import type { FilesSnapshot, PersonalFilesStore } from "./store";
import type { PersonalFilesPanelProps } from "./types";
import styles from "./personal-files.module.css";

/** A new keyed subtree prevents even one render of an earlier account's files. */
export function PersonalFilesPanel(props: PersonalFilesPanelProps) {
  const t = useBusinessText(messages);
  if (!props.contextKey.trim() || !props.currentUserLabel.trim()) return <section className={styles.panel} aria-label={t("个人附件")}>
    <div className={styles.card} role="alert"><h2>{t("个人附件暂不可用")}</h2><p>{t("请先确认当前登录身份，再查看本人附件。")}</p></div>
  </section>;
  return <ConnectedPanel key={JSON.stringify([props.contextKey, props.currentUserLabel])} {...props} />;
}

function ConnectedPanel({ api, currentUserLabel, onUnauthorized }: PersonalFilesPanelProps) {
  const store = useMemo(() => createPersonalFilesStore(api), [api]);
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  useLayoutEffect(() => { store.setOnUnauthorized(onUnauthorized); }, [store, onUnauthorized]);
  useLayoutEffect(() => { void store.start(); return () => store.stop(); }, [store]);
  return <PersonalFilesView currentUserLabel={currentUserLabel} snapshot={snapshot} store={store} />;
}

/** Internal view exported for real React render tests; hosts use PersonalFilesPanel. */
export function PersonalFilesView({ currentUserLabel, snapshot, store }: { currentUserLabel: string; snapshot: FilesSnapshot; store: PersonalFilesStore }) {
  const t = useBusinessText(messages);
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const denied = snapshot.phase === "unauthorized" || snapshot.phase === "forbidden";
  const loading = snapshot.phase === "loading";
  const busy = loading || snapshot.uploading || !!snapshot.downloading;
  const ready = snapshot.phase === "ready";
  const pages = Math.max(1, Math.min(10000, Math.ceil(snapshot.total / snapshot.pageSize)));
  // Denied/error/loading views never show retained rows, even if a caller holds an old snapshot.
  const rows = ready ? snapshot.items : [];
  return <section className={styles.panel} aria-label={t("个人附件")}>
    <header className={styles.heading}>
      <div><p className={styles.eyebrow}>{t("当前账号 · {value0}", { value0: currentUserLabel })}</p><h2>{t("个人附件")}</h2>
        <p className={styles.hint}>{t("仅管理本人上传的个人附件。企业贸易文档请在企业工作台中管理，本页附件不会自动进入企业资料或知识库。")}</p></div>
      <button type="button" className={styles.button} disabled={busy || denied} onClick={() => void store.load()}>{t("刷新列表")}</button>
    </header>
    {localizeMessage(t, snapshot.error) && <p className={styles.error} role="alert">{localizeMessage(t, snapshot.error)}</p>}
    {localizeMessage(t, snapshot.notice) && !denied && <p className={styles.notice} role="status">{localizeMessage(t, snapshot.notice)}</p>}
    {denied ? <div className={styles.card}><h3>{snapshot.phase === "unauthorized" ? t("请重新登录") : t("暂无访问权限")}</h3>
      <p className={styles.hint}>{snapshot.phase === "unauthorized" ? t("确认登录身份后重新进入个人附件。") : t("请联系管理员确认当前账号的访问权限。")}</p></div> : <>
      <section className={styles.card} aria-labelledby={`${id}-upload`}>
        <h3 id={`${id}-upload`}>{t("上传附件")}</h3>
        <p id={`${id}-help`} className={styles.hint}>{t("支持 JPEG、PNG、WebP、PDF、纯文本，单文件最大 5 MB。文件内容仍须通过服务端校验。")}</p>
        <div className={styles.uploadRow}>
          <label className={styles.fileLabel} htmlFor={`${id}-file`}>{t("选择本地文件")}<input ref={input} id={`${id}-file`} className={styles.fileInput} type="file" accept={FILE_ACCEPT} disabled={!ready || busy}
              aria-describedby={`${id}-help ${id}-selection`} onChange={event => {
                store.select(event.currentTarget.files?.[0] ?? null);
                event.currentTarget.value = "";
              }} />
          </label>
          <button type="button" className={`${styles.button} ${styles.primary}`} disabled={!ready || busy || !snapshot.selected}
            onClick={() => void store.upload()}>{snapshot.uploading ? t("上传中…") : t("上传附件")}</button>
        </div>
        <div id={`${id}-selection`} className={styles.selection} role="status">
          {snapshot.selected ? <><span>{t("已选择：{value0} · {value1}", { value0: snapshot.selected.name, value1: sizeLabel(snapshot.selected.size) })}</span>
            <button type="button" className={styles.button} disabled={busy} onClick={() => { store.select(null); if (input.current) input.current.value = ""; }}>{t("取消选择")}</button></> : <span>{t("尚未选择文件")}</span>}
        </div>
      </section>
      <section className={styles.card} aria-labelledby={`${id}-list`} aria-busy={loading}>
        <div className={styles.listHeading}><h3 id={`${id}-list`}>{t("我的附件")}</h3>{ready && <span className={styles.hint}>{t("共 {value0} 个", { value0: snapshot.total })}</span>}</div>
        {loading ? <p className={styles.empty} role="status">{t("正在读取个人附件…")}</p> : snapshot.phase === "error" ? <div className={styles.empty}>
          <p>{t("附件列表读取失败。")}</p><button type="button" className={styles.button} onClick={() => void store.load()}>{t("重新加载")}</button></div> : !rows.length ?
          <div className={styles.empty}><strong>{t("还没有个人附件")}</strong><p>{t("选择本地文件后点击“上传附件”，上传成功后会在这里显示。")}</p></div> :
          <ul className={styles.files}>{rows.map(row => <li key={row.id} className={styles.file}>
            <div className={styles.fileDetails}><strong className={styles.filename}>{row.originalName}</strong>
              <dl className={styles.metadata}><div><dt>{t("类型")}</dt><dd>{row.mimeType}</dd></div><div><dt>{t("大小")}</dt><dd>{sizeLabel(row.size)}</dd></div>
                <div><dt>{t("上传时间")}</dt><dd><time dateTime={row.createdAt}>{new Date(row.createdAt).toLocaleString("zh-CN", { hour12: false })}</time></dd></div></dl></div>
            <span className={row.status === "active" ? styles.available : styles.unavailable}>{t(statusLabels[row.status]) ?? t("不可用")}</span>
            <button type="button" className={styles.button} disabled={busy || row.status !== "active"}
              aria-label={t("下载 {value0}", { value0: row.originalName })} title={row.status === "active" ? t("下载本人附件") : t("当前文件不可下载，请联系管理员")}
              onClick={() => void store.download(row.id)}>{snapshot.downloading === row.id ? t("下载中…") : t("下载")}</button>
          </li>)}</ul>}
        {ready && <nav className={styles.pagination} aria-label={t("个人附件分页")}>
          <label className={styles.pageSize}>{t("每页")}<select value={snapshot.pageSize} disabled={busy} onChange={event => void store.load(1, Number(event.currentTarget.value))}>
              {[10, 20, 50, 100].map(size => <option key={size} value={size}>{t("{value0} 个", { value0: size })}</option>)}
            </select>
          </label>
          <span className={styles.hint}>{t("第 {value0} / {value1} 页", { value0: snapshot.page, value1: pages })}</span>
          <div className={styles.pageButtons}><button type="button" className={styles.button} disabled={busy || snapshot.page <= 1}
            onClick={() => void store.load(snapshot.page - 1)}>{t("上一页")}</button>
            <button type="button" className={styles.button} disabled={busy || snapshot.page >= pages}
              onClick={() => void store.load(snapshot.page + 1)}>{t("下一页")}</button></div>
        </nav>}
      </section>
    </>}
  </section>;
}
