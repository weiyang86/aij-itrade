"use client";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import { Alert, Button, Empty, Input, Modal, Select, Spin } from "antd";
import { PageHeading } from "@aij/ui";
import base from "../business-overview/business-overview.module.css";
import type { PdfKnowledgeProps } from "./types";
import { createPdfController, type PdfController, type PdfState } from "./state";
import styles from "./styles.module.css";

export function PdfKnowledgeView({ props, state: s, controller }: { props: PdfKnowledgeProps; state: PdfState; controller: PdfController }) {
  const refreshHeading = useRef<HTMLDivElement>(null);
  const busy = !!s.pending, blocked = busy || s.denied || s.suspended;
  const canWrite = props.permissions.operate && props.permissions.manage;
  const range = s.source?.pages[s.sourcePage - 1];
  return <section className={base.workbench} aria-label="文字PDF资料导入" aria-busy={busy}>
    <PageHeading className={base.heading} eyebrow="AI-iTrade / PDF 资料" title="文字 PDF 资料与页码来源"
      description={`${props.enterprise!.name} · 本人文件导入，原知识库保存与检索`} />
    <p className={base.hint}>文字 PDF 最多 5MB、20 页、50000 个 UTF-16 字符，正文还受原知识库 64KiB UTF-8 上限约束。不支持扫描件和加密文件。</p>
    {s.error && <div role="alert"><Alert type="error" showIcon title={s.error} /></div>}
    {s.notice && <p role="status">{s.notice}</p>}
    {busy && <div role="status"><Spin size="small" /> 正在{s.pending}…</div>}
    {s.suspended && <Button onClick={() => void controller.resume()}>重新加载当前企业</Button>}
    {!s.denied && !s.suspended && <>
      <section className={base.panel} aria-label="导入本人PDF">
        <h2>导入本人 PDF</h2>
        {!canWrite && <Alert type="info" title="导入还需企业操作权限" />}
        <form className={styles.form} onSubmit={event => { event.preventDefault(); void controller.submit(); }}>
          <label>资料编号<Input aria-label="PDF资料编号" value={s.draft.documentCode} maxLength={80} disabled={blocked || !canWrite}
            placeholder="例如 contract-2026-001" onChange={event => controller.changeDraft({ documentCode: event.target.value })} /></label>
          <label>标题<Input aria-label="PDF资料标题" value={s.draft.title} maxLength={160} disabled={blocked || !canWrite}
            onChange={event => controller.changeDraft({ title: event.target.value })} /></label>
          {props.upload ? <label>上传本人原文件<input type="file" accept=".pdf,application/pdf" aria-label="上传本人PDF" disabled={blocked || !canWrite}
            onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = "";
              if (file && document.visibilityState === "visible") void controller.upload(file, true); }} /></label> : <p>原文件上传尚未接线。</p>}
          {!!props.existingFiles?.length && <label>选择已有本人文件<Select aria-label="已有本人PDF" value={s.file?.id} disabled={blocked || !canWrite}
            options={props.existingFiles.filter(file => file.mimeType === "application/pdf" && file.status === "active" && file.size <= 5 * 1024 * 1024)
              .map(file => ({ value: file.id, label: file.originalName }))}
            onChange={id => controller.selectFile(props.existingFiles!.find(file => file.id === id) ?? null)} /></label>}
          {s.file && <p>待导入：{s.file.originalName} · {s.file.size.toLocaleString()} 字节</p>}
          <Button type="primary" htmlType="submit" disabled={blocked || !canWrite || !s.file || !s.draft.title.trim() || !/^[a-z0-9][a-z0-9._-]{1,79}$/.test(s.draft.documentCode)}>
            {s.binding ? "重试同一导入请求" : "解析并导入原知识库"}</Button>
        </form>
      </section>
      <section className={base.panel} aria-label="本人PDF导入记录">
        <div className={base.detailHeading} ref={refreshHeading}><h2>本人导入记录</h2><Button disabled={blocked} onClick={() => void controller.load()}>刷新记录</Button></div>
        {s.selected && !s.source && <p role="status">{s.selected.title} · 原知识版本 {s.selected.sourceRevision} · {s.selected.pageCount} 页 <Button disabled={blocked} onClick={() => void controller.open(s.selected!.id)}>核验原文与页码</Button></p>}
        {s.list && <>{s.list.items.length ? <ul className={base.records}>{s.list.items.map(item => <li key={item.id}>
          <div><strong>{item.title}</strong><small>{item.documentCode} · {item.file.originalName}</small><small>原知识版本 {item.sourceRevision} · {item.pageCount} 页 · {new Date(item.createdAt).toLocaleString("zh-CN")}</small></div>
          <Button disabled={blocked} onClick={() => void controller.open(item.id)}>核验原文与页码</Button>
        </li>)}</ul> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有本人 PDF 导入记录" />}
          <nav className={base.pagination} aria-label="PDF导入记录分页"><Button disabled={blocked || s.page <= 1} onClick={() => void controller.load(s.page - 1)}>上一页</Button>
            <span>第 {s.page} 页 / {Math.max(1, Math.ceil(s.list.total / s.list.pageSize))} 页 · 共 {s.list.total} 条</span>
            <Button disabled={blocked || s.page * s.list.pageSize >= s.list.total} onClick={() => void controller.load(s.page + 1)}>下一页</Button></nav>
        </>}
      </section>
    </>}
    <Modal title="已核验的原知识不可变版本" open={!!s.source && !!range} width={760} destroyOnHidden onCancel={controller.closeSource}
      afterClose={() => refreshHeading.current?.querySelector("button")?.focus()}
      footer={<Button onClick={controller.closeSource}>关闭原文</Button>}>
      {s.source && range && <>
      <h3>{s.source.title}</h3><p>{s.source.documentCode} · 原知识版本 {s.source.sourceRevision} · 共 {s.source.pageCount} 页</p>
      <p>原文件：{s.source.file.originalName} · {s.source.file.size.toLocaleString()} 字节</p>
      <p className={styles.hash}>原文件 SHA-256：{s.source.file.checksum}</p>
      <p>导入人：{s.source.actorMemberId} · {new Date(s.source.createdAt).toLocaleString("zh-CN")}</p>
      <label>定位原页码 <Select aria-label="原PDF页码" value={s.sourcePage} onChange={controller.page}
        options={s.source.pages.map(page => ({ value: page.page, label: `第 ${page.page} 页` }))} /></label>
      <p>UTF-16 位置 {range.start}–{range.end}（末位不含）</p>
      {range.start === range.end ? <p>本页未提取到文字。</p> : <pre className={styles.text}>{s.source.content.slice(range.start, range.end)}</pre>}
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
  if (!props.enterprise) return <Empty description="请先选择已授权企业" />;
  if (!props.memberId || !props.permissions.view || !props.permissions.manage) return <Alert type="warning" showIcon title="当前没有本人资料管理权限" />;
  if (!props.api) return <Alert type="info" showIcon title="PDF 导入接口尚未接线，当前不可用" />;
  const key = JSON.stringify([props.sessionKey, props.memberId, props.enterprise.id, props.permissions]);
  return <Connected key={key} props={props} />;
}
