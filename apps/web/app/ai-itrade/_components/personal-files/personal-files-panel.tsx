"use client";

import { useId, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { createPersonalFilesStore, FILE_ACCEPT, sizeLabel, statusLabels } from "./store";
import type { FilesSnapshot, PersonalFilesStore } from "./store";
import type { PersonalFilesPanelProps } from "./types";
import styles from "./personal-files.module.css";

/** A new keyed subtree prevents even one render of an earlier account's files. */
export function PersonalFilesPanel(props: PersonalFilesPanelProps) {
  if (!props.contextKey.trim() || !props.currentUserLabel.trim()) return <section className={styles.panel} aria-label="个人附件">
    <div className={styles.card} role="alert"><h2>个人附件暂不可用</h2><p>请先确认当前登录身份，再查看本人附件。</p></div>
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
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const denied = snapshot.phase === "unauthorized" || snapshot.phase === "forbidden";
  const loading = snapshot.phase === "loading";
  const busy = loading || snapshot.uploading || !!snapshot.downloading;
  const ready = snapshot.phase === "ready";
  const pages = Math.max(1, Math.min(10000, Math.ceil(snapshot.total / snapshot.pageSize)));
  // Denied/error/loading views never show retained rows, even if a caller holds an old snapshot.
  const rows = ready ? snapshot.items : [];
  return <section className={styles.panel} aria-label="个人附件">
    <header className={styles.heading}>
      <div><p className={styles.eyebrow}>当前账号 · {currentUserLabel}</p><h2>个人附件</h2>
        <p className={styles.hint}>仅管理本人上传的个人附件。企业贸易文档请在企业工作台中管理，本页附件不会自动进入企业资料或知识库。</p></div>
      <button type="button" className={styles.button} disabled={busy || denied} onClick={() => void store.load()}>刷新列表</button>
    </header>
    {snapshot.error && <p className={styles.error} role="alert">{snapshot.error}</p>}
    {snapshot.notice && !denied && <p className={styles.notice} role="status">{snapshot.notice}</p>}
    {denied ? <div className={styles.card}><h3>{snapshot.phase === "unauthorized" ? "请重新登录" : "暂无访问权限"}</h3>
      <p className={styles.hint}>{snapshot.phase === "unauthorized" ? "确认登录身份后重新进入个人附件。" : "请联系管理员确认当前账号的访问权限。"}</p></div> : <>
      <section className={styles.card} aria-labelledby={`${id}-upload`}>
        <h3 id={`${id}-upload`}>上传附件</h3>
        <p id={`${id}-help`} className={styles.hint}>支持 JPEG、PNG、WebP、PDF、纯文本，单文件最大 5 MB。文件内容仍须通过服务端校验。</p>
        <div className={styles.uploadRow}>
          <label className={styles.fileLabel} htmlFor={`${id}-file`}>选择本地文件
            <input ref={input} id={`${id}-file`} className={styles.fileInput} type="file" accept={FILE_ACCEPT} disabled={!ready || busy}
              aria-describedby={`${id}-help ${id}-selection`} onChange={event => {
                store.select(event.currentTarget.files?.[0] ?? null);
                event.currentTarget.value = "";
              }} />
          </label>
          <button type="button" className={`${styles.button} ${styles.primary}`} disabled={!ready || busy || !snapshot.selected}
            onClick={() => void store.upload()}>{snapshot.uploading ? "上传中…" : "上传附件"}</button>
        </div>
        <div id={`${id}-selection`} className={styles.selection} role="status">
          {snapshot.selected ? <><span>已选择：{snapshot.selected.name} · {sizeLabel(snapshot.selected.size)}</span>
            <button type="button" className={styles.button} disabled={busy} onClick={() => { store.select(null); if (input.current) input.current.value = ""; }}>取消选择</button></> : <span>尚未选择文件</span>}
        </div>
      </section>
      <section className={styles.card} aria-labelledby={`${id}-list`} aria-busy={loading}>
        <div className={styles.listHeading}><h3 id={`${id}-list`}>我的附件</h3>{ready && <span className={styles.hint}>共 {snapshot.total} 个</span>}</div>
        {loading ? <p className={styles.empty} role="status">正在读取个人附件…</p> : snapshot.phase === "error" ? <div className={styles.empty}>
          <p>附件列表读取失败。</p><button type="button" className={styles.button} onClick={() => void store.load()}>重新加载</button></div> : !rows.length ?
          <div className={styles.empty}><strong>还没有个人附件</strong><p>选择本地文件后点击“上传附件”，上传成功后会在这里显示。</p></div> :
          <ul className={styles.files}>{rows.map(row => <li key={row.id} className={styles.file}>
            <div className={styles.fileDetails}><strong className={styles.filename}>{row.originalName}</strong>
              <dl className={styles.metadata}><div><dt>类型</dt><dd>{row.mimeType}</dd></div><div><dt>大小</dt><dd>{sizeLabel(row.size)}</dd></div>
                <div><dt>上传时间</dt><dd><time dateTime={row.createdAt}>{new Date(row.createdAt).toLocaleString("zh-CN", { hour12: false })}</time></dd></div></dl></div>
            <span className={row.status === "active" ? styles.available : styles.unavailable}>{statusLabels[row.status] ?? "不可用"}</span>
            <button type="button" className={styles.button} disabled={busy || row.status !== "active"}
              aria-label={`下载 ${row.originalName}`} title={row.status === "active" ? "下载本人附件" : "当前文件不可下载，请联系管理员"}
              onClick={() => void store.download(row.id)}>{snapshot.downloading === row.id ? "下载中…" : "下载"}</button>
          </li>)}</ul>}
        {ready && <nav className={styles.pagination} aria-label="个人附件分页">
          <label className={styles.pageSize}>每页
            <select value={snapshot.pageSize} disabled={busy} onChange={event => void store.load(1, Number(event.currentTarget.value))}>
              {[10, 20, 50, 100].map(size => <option key={size} value={size}>{size} 个</option>)}
            </select>
          </label>
          <span className={styles.hint}>第 {snapshot.page} / {pages} 页</span>
          <div className={styles.pageButtons}><button type="button" className={styles.button} disabled={busy || snapshot.page <= 1}
            onClick={() => void store.load(snapshot.page - 1)}>上一页</button>
            <button type="button" className={styles.button} disabled={busy || snapshot.page >= pages}
              onClick={() => void store.load(snapshot.page + 1)}>下一页</button></div>
        </nav>}
      </section>
    </>}
  </section>;
}
