"use client";
import { useBusinessText } from "../business-locale/context";
import { messages } from "./messages";
import { localizeMessage } from "../business-overview/ui-text";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Alert, Button, Empty, Input, Modal, Select, Spin } from "antd";
import { PageHeading } from "@aij/ui";
import base from "../business-overview/business-overview.module.css";
import type { PdfKnowledgeProps } from "./types";
import { createPdfController, type PdfController, type PdfState } from "./state";
import styles from "./styles.module.css";

export function PdfKnowledgeView({ props, state: s, controller }: { props: PdfKnowledgeProps; state: PdfState; controller: PdfController }) {
  const t = useBusinessText(messages);
  const refreshHeading = useRef<HTMLDivElement>(null);
  const busy = !!s.pending, blocked = busy || s.denied || s.suspended;
  const canWrite = props.permissions.operate && props.permissions.manage;
  const range = s.source?.pages[s.sourcePage - 1];
  return <section className={`${base.workbench} ${styles.workbench}`} aria-label={t("文字PDF资料导入")} aria-busy={busy}>
    <PageHeading className={base.heading} eyebrow={t("AI-iTrade / PDF 资料")} title={t("文字 PDF 资料与页码来源")}
      description={t("{value0} · 本人文件导入，原知识库保存与检索", { value0: props.enterprise!.name })} />
    <p className={base.hint}>{t("文字 PDF 最多 5MB、20 页、50000 个 UTF-16 字符，正文还受原知识库 64KiB UTF-8 上限约束。不支持扫描件和加密文件。")}</p>
    {localizeMessage(t, s.error) && <div role="alert"><Alert type="error" showIcon title={localizeMessage(t, s.error)} /></div>}
    {localizeMessage(t, s.notice) && <p role="status">{localizeMessage(t, s.notice)}</p>}
    {busy && <div role="status"><Spin size="small" />{t(" 正在{value0}…", { value0: s.pending })}</div>}
    {s.suspended && <Button onClick={() => void controller.resume()}>{t("重新加载当前企业")}</Button>}
    {!s.denied && !s.suspended && <>
      <section className={base.panel} aria-label={t("导入本人PDF")}>
        <h2>{t("导入本人 PDF")}</h2>
        {!canWrite && <Alert type="info" title={t("导入还需企业操作权限")} />}
        <form className={styles.form} onSubmit={event => { event.preventDefault(); void controller.submit(); }}>
          <label>{t("资料编号")}<Input aria-label={t("PDF资料编号")} value={s.draft.documentCode} maxLength={80} disabled={blocked || !canWrite}
            placeholder={t("例如 contract-2026-001")} onChange={event => controller.changeDraft({ documentCode: event.target.value })} /></label>
          <label>{t("标题")}<Input aria-label={t("PDF资料标题")} value={s.draft.title} maxLength={160} disabled={blocked || !canWrite}
            onChange={event => controller.changeDraft({ title: event.target.value })} /></label>
          {props.upload ? <label>{t("上传本人原文件")}<input type="file" accept=".pdf,application/pdf" aria-label={t("上传本人PDF")} disabled={blocked || !canWrite}
            onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = "";
              if (file && document.visibilityState === "visible") void controller.upload(file, true); }} /></label> : <p>{t("原文件上传尚未接线。")}</p>}
          {!!props.existingFiles?.length && <label>{t("选择已有本人文件")}<Select aria-label={t("已有本人PDF")} value={s.file?.id} disabled={blocked || !canWrite}
            options={props.existingFiles.filter(file => file.mimeType === "application/pdf" && file.status === "active" && file.size <= 5 * 1024 * 1024)
              .map(file => ({ value: file.id, label: file.originalName }))}
            onChange={id => controller.selectFile(props.existingFiles!.find(file => file.id === id) ?? null)} /></label>}
          {s.file && <p>{t("待导入：{value0} · {value1} 字节", { value0: s.file.originalName, value1: s.file.size.toLocaleString() })}</p>}
          <Button type="primary" htmlType="submit" disabled={blocked || !canWrite || !s.file || !s.draft.title.trim() || !/^[a-z0-9][a-z0-9._-]{1,79}$/.test(s.draft.documentCode)}>
            {s.binding ? t("重试同一导入请求") : t("解析并导入原知识库")}</Button>
        </form>
      </section>
      <section className={base.panel} aria-label={t("本人PDF导入记录")}>
        <div className={base.detailHeading} ref={refreshHeading}><h2>{t("本人导入记录")}</h2><Button disabled={blocked} onClick={() => void controller.load()}>{t("刷新记录")}</Button></div>
        {s.selected && !s.source && <p role="status">{t("{value0} · 原知识版本 {value1} · {value2} 页 ", { value0: s.selected.title, value1: s.selected.sourceRevision, value2: s.selected.pageCount })}<Button disabled={blocked} onClick={() => void controller.open(s.selected!.id)}>{t("核验原文与页码")}</Button></p>}
        {s.list && <>{s.list.items.length ? <ul className={base.records}>{s.list.items.map(item => <li key={item.id}>
          <div><strong>{item.title}</strong><small>{item.documentCode} · {item.file.originalName}</small><small>{t("原知识版本 {value0} · {value1} 页 · {value2}", { value0: item.sourceRevision, value1: item.pageCount, value2: new Date(item.createdAt).toLocaleString("zh-CN") })}</small></div>
          <Button disabled={blocked} onClick={() => void controller.open(item.id)}>{t("核验原文与页码")}</Button>
        </li>)}</ul> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("还没有本人 PDF 导入记录")} />}
          <nav className={base.pagination} aria-label={t("PDF导入记录分页")}><Button disabled={blocked || s.page <= 1} onClick={() => void controller.load(s.page - 1)}>{t("上一页")}</Button>
            <span>{t("第 {value0} 页 / {value1} 页 · 共 {value2} 条", { value0: s.page, value1: Math.max(1, Math.ceil(s.list.total / s.list.pageSize)), value2: s.list.total })}</span>
            <Button disabled={blocked || s.page * s.list.pageSize >= s.list.total} onClick={() => void controller.load(s.page + 1)}>{t("下一页")}</Button></nav>
        </>}
      </section>
    </>}
    <Modal title={t("已核验的原知识不可变版本")} open={!!s.source && !!range} width={760} destroyOnHidden onCancel={controller.closeSource}
      afterClose={() => refreshHeading.current?.querySelector("button")?.focus()}
      footer={<Button onClick={controller.closeSource}>{t("关闭原文")}</Button>}>
      {s.source && range && <>
      <h3>{s.source.title}</h3><p>{t("{value0} · 原知识版本 {value1} · 共 {value2} 页", { value0: s.source.documentCode, value1: s.source.sourceRevision, value2: s.source.pageCount })}</p>
      <p>{t("原文件：{value0} · {value1} 字节", { value0: s.source.file.originalName, value1: s.source.file.size.toLocaleString() })}</p>
      <p className={styles.hash}>{t("原文件 SHA-256：{value0}", { value0: s.source.file.checksum })}</p>
      <p>{t("导入人：{value0} · {value1}", { value0: s.source.actorMemberId, value1: new Date(s.source.createdAt).toLocaleString("zh-CN") })}</p>
      <label>{t("定位原页码 ")}<Select aria-label={t("原PDF页码")} value={s.sourcePage} onChange={controller.page}
        options={s.source.pages.map(page => ({ value: page.page, label: t("第 {value0} 页", { value0: page.page }) }))} /></label>
      <p>{t("UTF-16 位置 {value0}–{value1}（末位不含）", { value0: range.start, value1: range.end })}</p>
      {range.start === range.end ? <p>{t("本页未提取到文字。")}</p> : <pre className={styles.text}>{s.source.content.slice(range.start, range.end)}</pre>}
      </>}
    </Modal>
  </section>;
}
function Connected({ props }: { props: PdfKnowledgeProps }) {
  const [controller] = useState(() => createPdfController({ api: props.api!, enterpriseId: props.enterprise!.id,
    memberId: props.memberId, permissions: props.permissions, upload: props.upload }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useLayoutEffect(() => { controller.setApi(props.api!); }, [controller, props.api]);
  useLayoutEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  useEffect(() => {
    const clear = () => controller.clearPrivate();
    const visibility = () => { if (document.visibilityState !== "visible") clear(); };
    window.addEventListener("pagehide", clear); document.addEventListener("visibilitychange", visibility);
    return () => { window.removeEventListener("pagehide", clear); document.removeEventListener("visibilitychange", visibility); };
  }, [controller]);
  return <PdfKnowledgeView props={props} state={state} controller={controller} />;
}
export function PdfKnowledgePanel(props: PdfKnowledgeProps) {
  const t = useBusinessText(messages);
  if (!props.enterprise) return <Empty description={t("请先选择已授权企业")} />;
  if (!props.memberId || !props.permissions.view || !props.permissions.manage) return <Alert type="warning" showIcon title={t("当前没有本人资料管理权限")} />;
  if (!props.api) return <Alert type="info" showIcon title={t("PDF 导入接口尚未接线，当前不可用")} />;
  const key = JSON.stringify([props.sessionKey, props.memberId, props.enterprise.id, props.permissions]);
  return <Connected key={key} props={props} />;
}
