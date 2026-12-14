"use client";

import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { Alert, Button, Empty, Input, Modal, Select, Spin } from "antd";
import { PageHeading } from "@aij/ui";
import { WorkspaceTabs } from "../knowledge-portal/retained-tabs";
import { useBusinessLocale, useBusinessText } from "../business-locale/context";
import base from "../business-overview/business-overview.module.css";
import { batchLabels, rowLabels } from "./model";
import { industryCatalogMessages, industryNames, themeNames } from "./messages";
import { industrySample, sampleCsv, SAMPLE_DATASET_VERSION } from "./samples";
import { createIndustryCatalogController, type CatalogState, type IndustryCatalogController } from "./state";
import type { IndustryCatalogProps } from "./types";
import styles from "./styles.module.css";

export function IndustryCatalogView({ props, state: s, controller: c }: { props: IndustryCatalogProps; state: CatalogState; controller: IndustryCatalogController }) {
  const t = useBusinessText(industryCatalogMessages), locale = useBusinessLocale();
  const time = (v: string) => new Date(v).toLocaleString(({ zh: "zh-CN", en: "en-GB", id: "id-ID", th: "th-TH", vi: "vi-VN" })[locale], { hour12: false });
  const busy = !!s.pending, blocked = busy || s.denied || s.suspended || props.enabled !== true;
  const manage = props.permissions.manage, write = manage && props.permissions.operate;
  const formBlocked = blocked || !write || !s.directory || !!s.binding;
  const sample = industrySample(s.draft.industry, s.draft.theme);
  const industries = s.directory?.industries.map(x => ({ value: x.id, label: t(industryNames[x.id]) }));
  const themes = s.directory?.themes.map(x => ({ value: x.id, label: t(themeNames[x.id]) }));
  return <section className={`${base.workbench} ${styles.workbench}`} aria-label={t("行业主题资料目录")} aria-busy={busy}>
    <header className={styles.catalogHero}>
      <span className={styles.heroIcon} aria-hidden="true"><i /></span>
      <PageHeading className={styles.heroHeading} eyebrow={t("AI-iTrade / 本人资料")} title={t("行业主题资料目录")}
        description={t("{enterprise} · 导入与准确版本溯源", { enterprise: props.enterprise?.name ?? t("未选择企业") })} />
      {industries?.length ? <ul className={styles.industries}>{industries.map(item => <li key={item.value}>{item.label}</li>)}</ul> : null}
    </header>
    {props.enabled !== true && <Alert type="info" showIcon title={t("资料目录尚未开放")} description={t("服务接入与权限核验完成后，当前企业可使用导入与来源查询。")} />}
    {!write && <Alert type="info" showIcon title={t("当前为只读访问")} description={t("导入需要企业操作与知识管理权限。")} />}
    {s.error && <div role="alert"><Alert type="error" showIcon title={t(s.error)} /></div>}
    {s.notice && <p role="status" className={base.hint}>{t(s.notice)}</p>}
    {busy && <div role="status"><Spin size="small" /> {t("正在核验资料与权限…")}</div>}
    {s.suspended && <Button disabled={busy || props.enabled !== true} onClick={() => void c.resume()}>{t("重新加载当前企业")}</Button>}
    {!s.denied && !s.suspended && (manage || props.permissions.query) && <WorkspaceTabs preRender label={t("行业主题资料目录")} tabs={[
      ...(props.permissions.query ? [{ id: "search", label: t("检索目录来源"), view: <section className={base.panel} aria-label={t("检索目录来源")}>
        <h2>{t("检索目录来源")}</h2><p className={base.hint}>{t("沿用本人原资料的词项检索；仅显示当前仍与目录版本一致的来源。后续修订不会改变已导入的历史版本。")}</p>
        <form className={styles.form} onSubmit={event => { event.preventDefault(); void c.query(); }}><label>{t("检索内容")}<Input aria-label={t("检索内容")} disabled={blocked} maxLength={500} value={s.query} onChange={event => c.changeQuery(event.target.value)} /></label>
          <Button htmlType="submit" disabled={blocked || !s.query.trim()}>{t("检索本人来源")}</Button></form>
        {s.search?.result === "REFUSED" && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("没有匹配且仍有效的目录来源")} />}
        {s.search?.items.map(item => <article className={styles.evidence} key={item.rowId}><h3>{item.title}</h3><p>{item.excerpt}</p>
          <p className={base.hint}>{t("原版本 v{revision}", { revision: item.revision })}</p><ol>{item.locations.map(l => <li key={`${l.start}:${l.end}`}>{t("文本位置 {start}–{end}（UTF-16，末位不含）：", { start: l.start, end: l.end })}{l.text}</li>)}</ol>
          <Button disabled={blocked || !manage} onClick={() => void c.source({ id: item.rowId, documentId: item.documentId, revision: item.revision, checksum: item.checksum })}>{t("核验并查看原版本")}</Button>
        </article>)}
      </section> }] : []),
      ...(manage ? [
        { id: "import", label: t("导入本人资料"), view: <section className={base.panel} aria-label={t("导入行业主题资料")}>
        <h2>{t("导入本人资料")}</h2>
        <p className={base.hint}>{t("粘贴 UTF-8 文本或 CSV 内容，最多 50KiB、10 数据行。CSV 必须依次包含 documentCode,title,content 三列，原 CSV 单元格限制优先。重复内容沿用原版本，不覆盖原资料。")}</p>
        <form className={styles.form} onSubmit={event => { event.preventDefault(); void c.submit(); }}>
          <div className={styles.columns}>
            <label>{t("行业")}<Select aria-label={t("行业")} disabled={formBlocked} value={s.draft.industry} options={industries} onChange={industry => c.changeDraft({ industry })} /></label>
            <label>{t("主题")}<Select aria-label={t("资料主题")} disabled={formBlocked} value={s.draft.theme} options={themes} onChange={theme => c.changeDraft({ theme })} /></label>
          </div>
          <div className={styles.actions}>
            <Button htmlType="button" disabled={formBlocked || !sample} onClick={c.loadSample}>{t("载入本行业资料")}</Button>
            {sample && <Button href={`data:text/csv;charset=utf-8,${encodeURIComponent(sampleCsv(sample))}`} download={`${sample.documentCode}.csv`} disabled={formBlocked}>{t("下载当前资料 CSV")}</Button>}
          </div>
          <p className={base.hint}>{t("资料版本 {version} · 仅填入当前行业与主题的草稿，不会自动导入；载入会替换未绑定草稿，请先保留原输入。", { version: SAMPLE_DATASET_VERSION })}</p>
          <label>{t("导入方式")}<Select aria-label={t("导入方式")} disabled={formBlocked} value={s.draft.format} options={[{ value: "text", label: t("单份文本资料") }, { value: "csv", label: t("CSV 内容") }]} onChange={format => c.changeDraft({ format })} /></label>
          {s.draft.format === "csv" ? <label>{t("CSV 内容")}<Input.TextArea aria-label={t("CSV 内容")} disabled={formBlocked} value={s.draft.csv} rows={8} maxLength={51200} placeholder="documentCode,title,content" onChange={event => c.changeDraft({ csv: event.target.value })} /></label> : <>
            <label>{t("资料编号")}<Input aria-label={t("资料编号")} disabled={formBlocked} value={s.draft.documentCode} maxLength={80} placeholder="sample-01" onChange={event => c.changeDraft({ documentCode: event.target.value })} /></label>
            <label>{t("标题")}<Input aria-label={t("资料标题")} disabled={formBlocked} value={s.draft.title} maxLength={160} onChange={event => c.changeDraft({ title: event.target.value })} /></label>
            <label>{t("正文")}<Input.TextArea aria-label={t("资料正文")} disabled={formBlocked} value={s.draft.content} rows={8} maxLength={50000} onChange={event => c.changeDraft({ content: event.target.value })} /></label>
          </>}
          <div className={styles.actions}>
            <Button type="primary" htmlType="submit" disabled={blocked || !write || !s.directory || (!s.binding && (s.draft.format === "csv" ? !s.draft.csv.trim() : !s.draft.documentCode.trim() || !s.draft.title.trim() || !s.draft.content.trim()))}>{t(s.binding ? "重试同一导入" : "校验并导入")}</Button>
            <Button disabled={blocked || !write} onClick={c.newImport}>{t("新建另一批导入")}</Button>
          </div>
          {s.binding && <p className={base.hint}>{t("本次输入已绑定同一请求键；失败或结果未知时可重试。修改内容请新建另一批导入。")}</p>}
        </form>
      </section> },
        { id: "batches", label: t("导入批次"), view: <div className={styles.batchGrid}><section className={base.panel} aria-label={t("本人导入批次")}>
        <div className={base.detailHeading}><h2>{t("导入批次")}</h2><Button disabled={blocked} onClick={() => void c.reload()}>{t("刷新批次")}</Button></div>
        <div className={styles.columns}>
          <label>{t("筛选行业")}<Select aria-label={t("筛选行业")} allowClear placeholder={t("全部行业")} disabled={blocked || !s.directory} value={s.filters.industry}
            options={industries} onChange={industry => void c.reload(1, { ...s.filters, industry })} /></label>
          <label>{t("筛选主题")}<Select aria-label={t("筛选主题")} allowClear placeholder={t("全部主题")} disabled={blocked || !s.directory} value={s.filters.theme}
            options={themes} onChange={theme => void c.reload(1, { ...s.filters, theme })} /></label>
        </div>
        {s.batches ? <>
          {s.batches.items.length ? <ul className={base.records}>{s.batches.items.map(b => <li key={b.id}>
            <div><strong>{t(batchLabels[b.status])}</strong><small>{t(industryNames[b.industry])} · {t(themeNames[b.theme])}</small>
              <small>{t("{time} · {total} 行 · 新增 {imported} / 重复 {duplicate} / 无效 {invalid}", { time: time(b.createdAt), total: b.totalRows, imported: b.importedRows, duplicate: b.duplicateRows, invalid: b.invalidRows })}</small><small className={styles.hash}>{b.id}</small></div>
            <Button disabled={blocked} onClick={() => void c.detail(b.id)}>{t("查看逐行结果")}</Button>
          </li>)}</ul> : <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("还没有本人导入批次")} />}
          <nav className={base.pagination} aria-label={t("导入批次分页")}><Button disabled={blocked || s.batches.page <= 1} onClick={() => void c.reload(s.page - 1)}>{t("上一页")}</Button>
            <span>{t("第 {page} 页 / {pages} 页 · 共 {total} 批", { page: s.batches.page, pages: Math.max(1, Math.ceil(s.batches.total / 20)), total: s.batches.total })}</span>
            <Button disabled={blocked || s.batches.page * 20 >= s.batches.total} onClick={() => void c.reload(s.page + 1)}>{t("下一页")}</Button></nav>
        </> : !busy && <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={t("刷新以读取已保存的导入批次")} />}
      </section>
        {s.batch && <section className={base.panel} aria-label={t("批次逐行结果")}>
        <h2>{t(batchLabels[s.batch.status])}</h2><p className={base.hint}>{t("{time} · 共 {total} 行", { time: time(s.batch.createdAt), total: s.batch.totalRows })}{s.batch.idempotentReplay ? ` · ${t("同一请求结果")}` : ""}</p>
        <ul className={base.records}>{s.batch.rows.map(row => <li key={row.id}><div><strong>{t("第 {row} 行 · {status}", { row: row.rowNumber, status: t(rowLabels[row.status]) })}</strong>
          {row.status === "invalid" ? <small>{t("请检查编号、标题与正文；该行没有建立知识资料。")}</small> : <><small>{row.documentId} · {t("准确原版本 v{revision}", { revision: row.revision! })}</small><small className={styles.hash}>SHA-256 {row.checksum}</small></>}</div>
          {row.documentId && <Button disabled={blocked || !manage} onClick={() => void c.source(row)}>{t("核验并查看原版本")}</Button>}
          {row.status === "invalid" && props.onCorrectionRow && <Button disabled={blocked || !write} onClick={() => props.onCorrectionRow?.(row.id)}>{t("修正失败行")}</Button>}</li>)}</ul>
      </section>}
        </div> },
      ] : []),
    ]} />}

    {s.source && <Modal title={t("已保存的准确原资料版本")} open onCancel={c.closeSource} destroyOnHidden width={760} footer={<Button onClick={c.closeSource}>{t("关闭原文")}</Button>}>
      <h3>{s.source.title}</h3><p>{s.source.documentCode} · v{s.source.revision} · {time(s.source.savedAt)}</p>
      <p className={styles.hash}>SHA-256 {s.source.checksum}</p><p className={base.hint}>{t("已按当前成员与原资料权限重新核验；以下正文直接来自原资料的准确历史版本。")}</p>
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
  const t = useBusinessText(industryCatalogMessages);
  if (!props.enterprise) return <Empty description={t("请先选择已授权企业")} />;
  if (!props.permissions.view) return <Alert type="warning" showIcon title={t("当前没有企业资料访问权限")} />;
  const key = JSON.stringify([props.sessionKey, props.enterprise.id, props.permissions.view, props.permissions.operate, props.permissions.manage, props.permissions.query, props.enabled === true]);
  return <Connected key={key} props={props} />;
}
