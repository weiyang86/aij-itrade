"use client";

import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { Alert, Button, Empty, Input, Modal, Spin } from "antd";
import base from "../business-overview/business-overview.module.css";
import { createCatalogCorrectionsController, type CatalogCorrectionsController, type CorrectionsState } from "./state";
import type { CatalogCorrectionsProps } from "./types";
import styles from "./styles.module.css";

const labels = { failed: "字段无效，未创建资料", imported: "已导入原资料", duplicate: "重复，沿用原资料版本" };
export function CatalogCorrectionsView({ props, state: s, controller: c }: { props: CatalogCorrectionsProps; state: CorrectionsState; controller: CatalogCorrectionsController }) {
  const busy = !!s.pending, blocked = busy || s.denied || s.suspended || props.enabled !== true;
  const editable = !blocked && props.permissions.operate && !!s.detail && !s.detail.resolved && s.detail.attempts.length < 3;
  return <section className={base.panel} aria-label="修正本人导入失败行" aria-busy={busy}>
    <div className={base.detailHeading}><h2>修正本人导入失败行</h2><Button disabled={blocked || !props.permissions.manage} onClick={() => void c.reload()}>重新核验历史并编辑</Button></div>
    <p className={base.hint}>{props.enterprise?.name} · 原失败行没有保存输入正文，请重新填写编号、标题和正文。原批次、原失败行与原计数保持原样；每行最多三次修正尝试。</p>
    {props.enabled !== true && <Alert type="info" showIcon title="导入修正尚未开放" description="服务接入与权限核验完成后开放。" />}
    {!props.permissions.operate && <Alert type="info" showIcon title="当前为只读访问" description="提交修正需要企业操作与知识管理权限。" />}
    {s.error && <div role="alert"><Alert type="error" showIcon title={s.error} /></div>}
    {s.notice && <p role="status" className={base.hint}>{s.notice}</p>}
    {busy && <div role="status"><Spin size="small" /> 正在核验原资料与修正历史…</div>}
    {s.suspended && <Button disabled={busy || props.enabled !== true} onClick={() => void c.resume()}>重新加载当前企业</Button>}
    {!s.denied && !s.suspended && s.detail && <>
      <p>原批次 <code>{s.detail.row.batchId}</code> · 第 {s.detail.row.rowNumber} 行 · 原状态：字段无效</p>
      <p className={styles.hash}>原输入 SHA-256 {s.detail.row.inputDigest}</p>
      <p>已尝试 {s.detail.attempts.length} / {s.detail.maxAttempts} 次{s.detail.resolved ? " · 已修正完成" : s.detail.attempts.length === 3 ? " · 次数已用尽" : ""}</p>
      {props.permissions.operate && !s.detail.resolved && <form className={styles.form} onSubmit={event => { event.preventDefault(); c.requestSubmit(); }}>
        <label>重新填写资料编号<Input aria-label="修正资料编号" disabled={!editable || !!s.binding} maxLength={80} value={s.draft.documentCode} onChange={e => c.changeDraft({ documentCode: e.target.value })} /></label>
        <label>重新填写标题<Input aria-label="修正资料标题" disabled={!editable || !!s.binding} maxLength={160} value={s.draft.title} onChange={e => c.changeDraft({ title: e.target.value })} /></label>
        <label>重新填写正文<Input.TextArea aria-label="修正资料正文" disabled={!editable || !!s.binding} maxLength={50000} rows={7} value={s.draft.content} onChange={e => c.changeDraft({ content: e.target.value })} /></label>
        <p className={base.hint}>合计最多 50KiB UTF-8。重复正文沿用本人原资料的准确版本；业务字段校验失败也会占用一次尝试。</p>
        <Button type="primary" htmlType="submit" disabled={blocked || !props.permissions.operate || (!s.binding && (!editable || !s.draft.documentCode.trim() || !s.draft.title.trim() || !s.draft.content.trim()))}>{s.binding ? "确认重试同一请求" : "确认修正并导入"}</Button>
        {s.binding && <p className={base.hint}>本次输入与请求键已保留。结果未知时仅手动重放同一请求；编辑前请重新核验历史。</p>}
      </form>}
      <h3>独立修正历史</h3>
      {s.detail.attempts.length ? <ol className={base.records}>{s.detail.attempts.map(a => <li key={a.id}><div><strong>第 {a.attemptNumber} 次 · {labels[a.status]}</strong>
        <small>{new Date(a.createdAt).toLocaleString("zh-CN", { hour12: false })}</small><small className={styles.hash}>输入 SHA-256 {a.inputDigest}</small>
        {a.revision && <small>准确原版本 v{a.revision}</small>}</div>
        {a.status !== "failed" && <Button disabled={blocked} onClick={() => void c.source(a.id)}>查看本次准确来源</Button>}</li>)}</ol>
        : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="尚未提交修正尝试" />}
    </>}
    {s.confirming && <Modal open title="确认提交本次修正" onCancel={c.cancelSubmit} onOk={() => void c.submit()} okText="确认提交" cancelText="返回编辑" destroyOnHidden>
      <p>这将提交重新填写的本人资料，并新增一次独立修正尝试。原失败行和批次计数不会改变。</p>
    </Modal>}
    {s.source && <Modal open title="本次修正的准确原资料版本" onCancel={c.closeSource} width={760} destroyOnHidden footer={<Button onClick={c.closeSource}>关闭原文</Button>}>
      <h3>{s.source.title}</h3><p>{s.source.documentCode} · v{s.source.revision}</p><p className={styles.hash}>SHA-256 {s.source.checksum}</p>
      <p className={base.hint}>已按当前成员与原资料权限重新核验。正文直接来自原资料保存的准确版本。</p><pre className={styles.text}>{s.source.content}</pre>
    </Modal>}
  </section>;
}
function Connected({ props }: { props: CatalogCorrectionsProps }) {
  const [controller] = useState(() => createCatalogCorrectionsController({ api: props.api, enterpriseId: props.enterprise!.id, rowId: props.rowId!, permissions: props.permissions, enabled: props.enabled }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useLayoutEffect(() => { controller.setApi(props.api); }, [controller, props.api]);
  useLayoutEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  useEffect(() => {
    const clear = () => controller.clearPrivate(), visibility = () => { if (document.visibilityState !== "visible") clear(); };
    window.addEventListener("blur", clear); window.addEventListener("pagehide", clear); document.addEventListener("visibilitychange", visibility);
    return () => { window.removeEventListener("blur", clear); window.removeEventListener("pagehide", clear); document.removeEventListener("visibilitychange", visibility); };
  }, [controller]);
  return <CatalogCorrectionsView props={props} state={state} controller={controller} />;
}
export function CatalogCorrectionsPanel(props: CatalogCorrectionsProps) {
  if (!props.enterprise) return <Empty description="请先选择已授权企业" />;
  if (!props.permissions.view || !props.permissions.manage) return <Alert type="warning" showIcon title="当前没有本人资料管理权限" />;
  if (!props.rowId) return <Empty description="从原导入批次选择本人字段无效的行进行修正" />;
  const key = JSON.stringify([props.sessionKey, props.enterprise.id, props.rowId, props.permissions.view, props.permissions.manage, props.permissions.operate, props.enabled === true]);
  return <Connected key={key} props={props} />;
}
