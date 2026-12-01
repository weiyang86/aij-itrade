"use client";

import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { Alert, Button, Empty, Input, Modal, Select, Spin } from "antd";
import { PageHeading } from "@aij/ui";
import base from "../business-overview/business-overview.module.css";
import { batchLabels, rowLabels } from "./model";
import { createIndustryCatalogController, type CatalogState, type IndustryCatalogController } from "./state";
import type { IndustryCatalogProps } from "./types";
import styles from "./styles.module.css";

const time = (v: string) => new Date(v).toLocaleString("zh-CN", { hour12: false });
export function IndustryCatalogView({ props, state: s, controller: c }: { props: IndustryCatalogProps; state: CatalogState; controller: IndustryCatalogController }) {
  const busy = !!s.pending, blocked = busy || s.denied || s.suspended || props.enabled !== true;
  const manage = props.permissions.manage, write = manage && props.permissions.operate;
  const formBlocked = blocked || !write || !s.directory || !!s.binding;
  return <section className={`${base.workbench} ${styles.workbench}`} aria-label="行业主题样例资料目录" aria-busy={busy}>
    <PageHeading className={base.heading} eyebrow="AI-iTrade / 本人资料" title="行业主题样例资料目录"
      description={`${props.enterprise?.name ?? "未选择企业"} · 导入与准确版本溯源`} />
    <p className={base.hint}>三个行业为合成样例，正式清单待确认。主题用于整理本人原知识资料，内容与版本仍由企业资料保存。</p>
    {props.enterprise?.synthetic && <p className={base.synthetic}>当前为合成测试企业，样例不代表真实行业数据库。</p>}
    {props.enabled !== true && <Alert type="info" showIcon title="资料目录尚未开放" description="服务接入与权限核验完成后，当前企业可使用导入与来源查询。" />}
    {!write && <Alert type="info" showIcon title="当前为只读访问" description="导入需要企业操作与知识管理权限。" />}
    {s.error && <div role="alert"><Alert type="error" showIcon title={s.error} /></div>}
    {s.notice && <p role="status" className={base.hint}>{s.notice}</p>}
    {busy && <div role="status"><Spin size="small" /> 正在核验资料与权限…</div>}
    {s.suspended && <Button disabled={busy || props.enabled !== true} onClick={() => void c.resume()}>重新加载当前企业</Button>}
    {!s.denied && !s.suspended && <>
      {manage && <section className={base.panel} aria-label="导入行业主题资料">
        <h2>导入本人资料</h2>
        <p className={base.hint}>粘贴 UTF-8 文本或 CSV 内容，最多 50KiB、10 数据行。CSV 必须依次包含 documentCode,title,content 三列，原 CSV 单元格限制优先。重复内容沿用原版本，不覆盖原资料。</p>
        <form className={styles.form} onSubmit={event => { event.preventDefault(); void c.submit(); }}>
          <div className={styles.columns}>
            <label>合成行业<Select aria-label="合成行业" disabled={formBlocked} value={s.draft.industry} options={s.directory?.industries.map(x => ({ value: x.id, label: x.name }))} onChange={industry => c.changeDraft({ industry })} /></label>
            <label>主题<Select aria-label="资料主题" disabled={formBlocked} value={s.draft.theme} options={s.directory?.themes.map(x => ({ value: x.id, label: x.name }))} onChange={theme => c.changeDraft({ theme })} /></label>
          </div>
          <label>导入方式<Select aria-label="导入方式" disabled={formBlocked} value={s.draft.format} options={[{ value: "text", label: "单份文本资料" }, { value: "csv", label: "CSV 内容" }]} onChange={format => c.changeDraft({ format })} /></label>
          {s.draft.format === "csv" ? <label>CSV 内容<Input.TextArea aria-label="CSV 内容" disabled={formBlocked} value={s.draft.csv} rows={8} maxLength={51200} placeholder={'documentCode,title,content\nsample-01,样例标题,合成资料正文'} onChange={event => c.changeDraft({ csv: event.target.value })} /></label> : <>
            <label>资料编号<Input aria-label="资料编号" disabled={formBlocked} value={s.draft.documentCode} maxLength={80} placeholder="sample-01" onChange={event => c.changeDraft({ documentCode: event.target.value })} /></label>
            <label>标题<Input aria-label="资料标题" disabled={formBlocked} value={s.draft.title} maxLength={160} onChange={event => c.changeDraft({ title: event.target.value })} /></label>
            <label>正文<Input.TextArea aria-label="资料正文" disabled={formBlocked} value={s.draft.content} rows={8} maxLength={50000} onChange={event => c.changeDraft({ content: event.target.value })} /></label>
          </>}
          <div className={styles.actions}>
            <Button type="primary" htmlType="submit" disabled={blocked || !write || !s.directory || (!s.binding && (s.draft.format === "csv" ? !s.draft.csv.trim() : !s.draft.documentCode.trim() || !s.draft.title.trim() || !s.draft.content.trim()))}>{s.binding ? "重试同一导入" : "校验并导入"}</Button>
            <Button disabled={blocked || !write} onClick={c.newImport}>新建另一批导入</Button>
          </div>
          {s.binding && <p className={base.hint}>本次输入已绑定同一请求键；失败或结果未知时可重试。修改内容请新建另一批导入。</p>}
        </form>
      </section>}
      {manage && <section className={base.panel} aria-label="本人导入批次">
        <div className={base.detailHeading}><h2>导入批次</h2><Button disabled={blocked} onClick={() => void c.reload()}>刷新批次</Button></div>
        <div className={styles.columns}>
          <label>筛选行业<Select aria-label="筛选行业" allowClear placeholder="全部合成行业" disabled={blocked || !s.directory} value={s.filters.industry}
            options={s.directory?.industries.map(x => ({ value: x.id, label: x.name }))} onChange={industry => void c.reload(1, { ...s.filters, industry })} /></label>
          <label>筛选主题<Select aria-label="筛选主题" allowClear placeholder="全部主题" disabled={blocked || !s.directory} value={s.filters.theme}
            options={s.directory?.themes.map(x => ({ value: x.id, label: x.name }))} onChange={theme => void c.reload(1, { ...s.filters, theme })} /></label>
        </div>
        {s.batches ? <>
          {s.batches.items.length ? <ul className={base.records}>{s.batches.items.map(b => <li key={b.id}>
            <div><strong>{batchLabels[b.status]}</strong><small>{s.directory?.industries.find(x => x.id === b.industry)?.name ?? b.industry} · {s.directory?.themes.find(x => x.id === b.theme)?.name ?? b.theme}</small>
              <small>{time(b.createdAt)} · {b.totalRows} 行 · 新增 {b.importedRows} / 重复 {b.duplicateRows} / 无效 {b.invalidRows}</small><small className={styles.hash}>{b.id}</small></div>
            <Button disabled={blocked} onClick={() => void c.detail(b.id)}>查看逐行结果</Button>
          </li>)}</ul> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有本人导入批次" />}
          <nav className={base.pagination} aria-label="导入批次分页"><Button disabled={blocked || s.batches.page <= 1} onClick={() => void c.reload(s.page - 1)}>上一页</Button>
            <span>第 {s.batches.page} 页 / {Math.max(1, Math.ceil(s.batches.total / 20))} 页 · 共 {s.batches.total} 批</span>
            <Button disabled={blocked || s.batches.page * 20 >= s.batches.total} onClick={() => void c.reload(s.page + 1)}>下一页</Button></nav>
        </> : !busy && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="刷新以读取已保存的导入批次" />}
      </section>}
      {s.batch && <section className={base.panel} aria-label="批次逐行结果">
        <h2>{batchLabels[s.batch.status]}</h2><p className={base.hint}>{time(s.batch.createdAt)} · 共 {s.batch.totalRows} 行{s.batch.idempotentReplay ? " · 同一请求结果" : ""}</p>
        <ul className={base.records}>{s.batch.rows.map(row => <li key={row.id}><div><strong>第 {row.rowNumber} 行 · {rowLabels[row.status]}</strong>
          {row.status === "invalid" ? <small>请检查编号、标题与正文；该行没有建立知识资料。</small> : <><small>{row.documentId} · 准确原版本 v{row.revision}</small><small className={styles.hash}>SHA-256 {row.checksum}</small></>}</div>
          {row.documentId && <Button disabled={blocked || !manage} onClick={() => void c.source(row)}>核验并查看原版本</Button>}
          {row.status === "invalid" && props.onCorrectionRow && <Button disabled={blocked || !write} onClick={() => props.onCorrectionRow?.(row.id)}>修正失败行</Button>}</li>)}</ul>
      </section>}
      {props.permissions.query && <section className={base.panel} aria-label="检索目录来源">
        <h2>检索目录来源</h2><p className={base.hint}>沿用本人原资料的词项检索；仅显示当前仍与目录版本一致的来源。后续修订不会改变已导入的历史版本。</p>
        <form className={styles.form} onSubmit={event => { event.preventDefault(); void c.query(); }}><label>检索内容<Input aria-label="检索内容" disabled={blocked} maxLength={500} value={s.query} onChange={event => c.changeQuery(event.target.value)} /></label>
          <Button htmlType="submit" disabled={blocked || !s.query.trim()}>检索本人来源</Button></form>
        {s.search?.result === "REFUSED" && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="没有匹配且仍有效的目录来源" />}
        {s.search?.items.map(item => <article className={styles.evidence} key={item.rowId}><h3>{item.title}</h3><p>{item.excerpt}</p>
          <p className={base.hint}>原版本 v{item.revision}</p><ol>{item.locations.map(l => <li key={`${l.start}:${l.end}`}>文本位置 {l.start}–{l.end}（UTF-16，末位不含）：{l.text}</li>)}</ol>
          <Button disabled={blocked || !manage} onClick={() => void c.source({ id: item.rowId, documentId: item.documentId, revision: item.revision, checksum: item.checksum })}>核验并查看原版本</Button>
        </article>)}
      </section>}
    </>}
    {s.source && <Modal title="已保存的准确原资料版本" open onCancel={c.closeSource} destroyOnHidden width={760} footer={<Button onClick={c.closeSource}>关闭原文</Button>}>
      <h3>{s.source.title}</h3><p>{s.source.documentCode} · v{s.source.revision} · {time(s.source.savedAt)}</p>
      <p className={styles.hash}>SHA-256 {s.source.checksum}</p><p className={base.hint}>已按当前成员与原资料权限重新核验；以下正文直接来自原资料的准确历史版本。</p>
      <pre className={styles.text}>{s.source.content}</pre>
    </Modal>}
  </section>;
}
function Connected({ props }: { props: IndustryCatalogProps }) {
  const [controller] = useState(() => createIndustryCatalogController({ api: props.api, enterpriseId: props.enterprise!.id, permissions: props.permissions, enabled: props.enabled }));
  const state = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);
  useLayoutEffect(() => { controller.setApi(props.api); }, [controller, props.api]);
  useLayoutEffect(() => { void controller.start(); return () => controller.dispose(); }, [controller]);
  useEffect(() => {
    const clear = () => controller.clearPrivate(), visibility = () => { if (document.visibilityState !== "visible") clear(); };
    window.addEventListener("blur", clear); window.addEventListener("pagehide", clear); document.addEventListener("visibilitychange", visibility);
    return () => { window.removeEventListener("blur", clear); window.removeEventListener("pagehide", clear); document.removeEventListener("visibilitychange", visibility); };
  }, [controller]);
  return <IndustryCatalogView props={props} state={state} controller={controller} />;
}
export function IndustryCatalogPanel(props: IndustryCatalogProps) {
  if (!props.enterprise) return <Empty description="请先选择已授权企业" />;
  if (!props.permissions.view) return <Alert type="warning" showIcon title="当前没有企业资料访问权限" />;
  const key = JSON.stringify([props.sessionKey, props.enterprise.id, props.permissions.view, props.permissions.operate, props.permissions.manage, props.permissions.query, props.enabled === true]);
  return <Connected key={key} props={props} />;
}
